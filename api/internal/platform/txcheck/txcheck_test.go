// Package txcheck reads the API's source for a transaction that asks the pool for a second connection.
//
// Such a function holds one connection while it waits for another. When as many of them run at once as the pool has
// connections, each waits for the others: nothing is saved and nobody else is served until they time out (acceptance
// audit A01, 30 Dec 2026: twelve learners saving an activity at once).
package txcheck

import (
	"go/ast"
	"go/parser"
	"go/token"
	"go/types"
	"io/fs"
	"path/filepath"
	"strings"
	"testing"
)

const root = "../.."

type method struct {
	pkg, typ, name, recv string
	body                 *ast.BlockStmt
	pos                  token.Position
	begins               bool // runs the function it is given inside a transaction of its own
}

// methods is every function and method of every package under internal, tests left out.
func methods(t *testing.T) []method {
	t.Helper()
	var out []method
	files := token.NewFileSet()
	err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") || strings.Contains(path, "dbgen") {
			return err
		}
		file, err := parser.ParseFile(files, path, nil, 0)
		if err != nil {
			return err
		}
		for _, d := range file.Decls {
			fn, ok := d.(*ast.FuncDecl)
			if !ok || fn.Body == nil {
				continue
			}
			if fn.Recv == nil || len(fn.Recv.List[0].Names) == 0 {
				out = append(out, method{pkg: filepath.Dir(path), name: fn.Name.Name, body: fn.Body, pos: files.Position(fn.Pos())})
				continue
			}
			typ := fn.Recv.List[0].Type
			if star, ok := typ.(*ast.StarExpr); ok {
				typ = star.X
			}
			if id, ok := typ.(*ast.Ident); ok {
				out = append(out, method{filepath.Dir(path), id.Name, fn.Name.Name, fn.Recv.List[0].Names[0].Name, fn.Body, files.Position(fn.Pos()), begins(fn)})
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(out) < 500 {
		t.Fatalf("only %d methods read: is %s still the API's internal folder?", len(out), root)
	}
	return out
}

// begins is whether a method takes a function and begins a transaction, as h.inTx(ctx, fn) does.
func begins(fn *ast.FuncDecl) bool {
	takes, opens := false, false
	for _, p := range fn.Type.Params.List {
		if _, ok := p.Type.(*ast.FuncType); ok {
			takes = true
		}
	}
	ast.Inspect(fn.Body, func(n ast.Node) bool {
		if sel, ok := n.(*ast.SelectorExpr); ok && strings.HasPrefix(sel.Sel.Name, "Begin") {
			opens = true
		}
		return !opens
	})
	return takes && opens
}

// through is the method called on the pool's owner (h.store, of h.store.pool) that itself reaches the pool.
func through(body ast.Node, owner string, reaches func(name string) bool) string {
	found := ""
	ast.Inspect(body, func(n ast.Node) bool {
		if call, ok := n.(*ast.CallExpr); ok {
			if sel, ok := call.Fun.(*ast.SelectorExpr); ok && types.ExprString(sel.X) == owner && reaches(sel.Sel.Name) {
				found = owner + "." + sel.Sel.Name
			}
		}
		return found == ""
	})
	return found
}

// ofReceiver is the field or method named when the expression is one of the receiver's own ("" otherwise).
func ofReceiver(e ast.Expr, recv string) string {
	if sel, ok := e.(*ast.SelectorExpr); ok && recv != "" {
		if id, ok := sel.X.(*ast.Ident); ok && id.Name == recv {
			return sel.Sel.Name
		}
	}
	return ""
}

// inTransaction is the function a call runs inside a transaction, when it is pgx.BeginFunc or BeginTxFunc, and what it
// takes its connection from. A call of one of the package's own methods that begins one is the same.
func inTransaction(n ast.Node, own func(name string) bool) (*ast.FuncLit, string) {
	call, ok := n.(*ast.CallExpr)
	if !ok || len(call.Args) == 0 {
		return nil, ""
	}
	if sel, ok := call.Fun.(*ast.SelectorExpr); ok && own(sel.Sel.Name) {
		fn, _ := call.Args[len(call.Args)-1].(*ast.FuncLit)
		return fn, types.ExprString(sel.X) + ".pool"
	}
	if len(call.Args) < 3 {
		return nil, ""
	}
	if sel, ok := call.Fun.(*ast.SelectorExpr); !ok || (sel.Sel.Name != "BeginFunc" && sel.Sel.Name != "BeginTxFunc") {
		return nil, ""
	}
	fn, _ := call.Args[len(call.Args)-1].(*ast.FuncLit)
	return fn, types.ExprString(call.Args[1])
}

// names is whether the code uses the pool a transaction was taken from, by the name it was taken by.
func names(body ast.Node, pool string) bool {
	found := false
	ast.Inspect(body, func(n ast.Node) bool {
		if e, ok := n.(ast.Expr); ok && types.ExprString(e) == pool {
			found = true
		}
		return !found
	})
	return found
}

// uses is how the code reaches the pool: itself, or through one of the receiver's methods that does.
func uses(body ast.Node, recv string, reaches func(name string) bool) string {
	found := ""
	ast.Inspect(body, func(n ast.Node) bool {
		if found != "" {
			return false
		}
		switch e := n.(type) {
		case *ast.CallExpr:
			// s.q.WithTx(tx) runs on the transaction, whatever s.q is.
			if sel, ok := e.Fun.(*ast.SelectorExpr); ok {
				if sel.Sel.Name == "WithTx" {
					return false
				}
				if ofReceiver(sel.X, recv) == "q" {
					found = "q." + sel.Sel.Name
					return false
				}
			}
			if name := ofReceiver(e.Fun, recv); name != "" && reaches(name) {
				found = name
				return false
			}
		case *ast.SelectorExpr:
			if ofReceiver(e, recv) == "pool" {
				found = "pool"
				return false
			}
		}
		return true
	})
	return found
}

func TestNoTransactionAsksThePoolForASecondConnection(t *testing.T) {
	all := methods(t)
	key := func(pkg, typ, name string) string { return pkg + "|" + typ + "|" + name }
	reach := map[string]bool{}
	inPackage := map[string]bool{} // package and method, whatever the type
	for changed := true; changed; {
		changed = false
		for _, m := range all {
			k := key(m.pkg, m.typ, m.name)
			if !reach[k] && uses(m.body, m.recv, func(name string) bool { return reach[key(m.pkg, m.typ, name)] }) != "" {
				reach[k], inPackage[m.pkg+"|"+m.name], changed = true, true, true
			}
		}
	}
	own := map[string]bool{}
	for _, m := range all {
		own[m.pkg+"|"+m.name] = own[m.pkg+"|"+m.name] || m.begins
	}
	for _, m := range all {
		ast.Inspect(m.body, func(n ast.Node) bool {
			if fn, pool := inTransaction(n, func(name string) bool { return own[m.pkg+"|"+name] }); fn != nil {
				owner := strings.TrimSuffix(pool, ".pool")
				if by := through(fn.Body, owner, func(name string) bool { return inPackage[m.pkg+"|"+name] }); by != "" && owner != m.recv {
					t.Errorf("%s:%d: %s holds a transaction and asks the pool again through %s", m.pos.Filename, m.pos.Line, m.name, by)
				} else if names(fn.Body, pool) {
					t.Errorf("%s:%d: %s holds a transaction and uses %s inside it", m.pos.Filename, m.pos.Line, m.name, pool)
				} else if by := uses(fn.Body, m.recv, func(name string) bool { return reach[key(m.pkg, m.typ, name)] }); by != "" {
					t.Errorf("%s:%d: %s.%s holds a transaction and asks the pool again through %s", m.pos.Filename, m.pos.Line, m.typ, m.name, by)
				}
			}
			return true
		})
	}
}
