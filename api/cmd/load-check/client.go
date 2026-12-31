package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"slices"
	"sort"
	"sync"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	// answerIn is longer than the API's own limit, so a request it gave up on is counted as its answer.
	answerIn   = 45 * time.Second
	openAtOnce = 6 // requests a browser sends to one server at a time
)

// call is one request and what may come back.
type call struct {
	name, method, path string
	body               any
	headers            map[string]string
	want               []int // 200 when empty
}

type measured struct {
	times []time.Duration
	bad   map[string]int
}

// client sends requests as anyone in the school and keeps how long each kind took.
type client struct {
	base   string
	tokens *identity.TokenIssuer
	http   *http.Client
	mu     sync.Mutex
	signed map[int64]string
	kinds  map[string]*measured
}

func newClient(base string, tokens *identity.TokenIssuer) *client {
	return &client{base: base, tokens: tokens, signed: map[int64]string{}, kinds: map[string]*measured{},
		http: &http.Client{Timeout: answerIn, Transport: &http.Transport{MaxIdleConns: 2000, MaxIdleConnsPerHost: 2000}}}
}

func (c *client) token(user int64) (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if t, ok := c.signed[user]; ok {
		return t, nil
	}
	pair, err := c.tokens.IssuePair(user)
	if err != nil {
		return "", fmt.Errorf("sign in user %d: %w", user, err)
	}
	c.signed[user] = pair.Access
	return pair.Access, nil
}

// do sends one request as user (0 = nobody) and returns the answer's status and body.
func (c *client) do(ctx context.Context, user int64, k call) (int, []byte) {
	var body io.Reader
	if k.body != nil {
		raw, err := json.Marshal(k.body)
		if err != nil {
			c.note(k.name, 0, "can't be sent: "+err.Error())
			return 0, nil
		}
		body = bytes.NewReader(raw)
	}
	req, err := http.NewRequestWithContext(ctx, k.method, c.base+"/api/v1/"+k.path, body)
	if err != nil {
		c.note(k.name, 0, "can't be sent: "+err.Error())
		return 0, nil
	}
	req.Header.Set("Content-Type", "application/json")
	for name, v := range k.headers {
		req.Header.Set(name, v)
	}
	if user != 0 {
		token, err := c.token(user)
		if err != nil {
			c.note(k.name, 0, err.Error())
			return 0, nil
		}
		req.Header.Set("Authorization", "Bearer "+token)
	}
	began := time.Now()
	res, err := c.http.Do(req)
	if err != nil {
		c.note(k.name, time.Since(began), "no answer")
		return 0, nil
	}
	defer res.Body.Close()
	answer, err := io.ReadAll(res.Body)
	took := time.Since(began)
	want := k.want
	if len(want) == 0 {
		want = []int{http.StatusOK}
	}
	switch {
	case err != nil:
		c.note(k.name, took, "cut off")
	case !slices.Contains(want, res.StatusCode):
		c.note(k.name, took, fmt.Sprintf("%d %.120s", res.StatusCode, answer))
	default:
		c.note(k.name, took, "")
	}
	return res.StatusCode, answer
}

// page opens a page: its requests go out as a browser sends them, and the page is there when the last is answered.
func (c *client) page(ctx context.Context, user int64, name string, calls []call) {
	began := time.Now()
	var wg sync.WaitGroup
	slots := make(chan struct{}, openAtOnce)
	for _, k := range calls {
		slots <- struct{}{}
		wg.Go(func() {
			defer func() { <-slots }()
			c.do(ctx, user, k)
		})
	}
	wg.Wait()
	c.note("WHOLE PAGE "+name, time.Since(began), "")
}

func (c *client) note(kind string, took time.Duration, bad string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	m := c.kinds[kind]
	if m == nil {
		m = &measured{bad: map[string]int{}}
		c.kinds[kind] = m
	}
	m.times = append(m.times, took)
	if bad != "" {
		m.bad[bad]++
	}
}

// report prints what was measured since the last report and starts again.
func (c *client) report(part string, took time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	names := make([]string, 0, len(c.kinds))
	requests, bad := 0, 0
	for name, m := range c.kinds {
		names = append(names, name)
		if len(name) < 5 || name[:5] != "WHOLE" {
			requests += len(m.times)
		}
		for _, n := range m.bad {
			bad += n
		}
	}
	sort.Strings(names)
	fmt.Printf("\n## %s\n%d requests in %.1fs (%.0f a second), %d failed\n\n", part, requests, took.Seconds(), float64(requests)/took.Seconds(), bad)
	fmt.Println("| Request | Times | p50 ms | p95 ms | p99 ms | Slowest ms | Failed |\n|---|---:|---:|---:|---:|---:|---:|")
	for _, name := range names {
		m := c.kinds[name]
		p, failed := percentiles(m.times), 0
		for _, n := range m.bad {
			failed += n
		}
		fmt.Printf("| %s | %d | %d | %d | %d | %d | %d |\n", name, len(m.times), p[0].Milliseconds(), p[1].Milliseconds(), p[2].Milliseconds(), p[3].Milliseconds(), failed)
	}
	for _, name := range names {
		for what, n := range c.kinds[name].bad {
			fmt.Printf("FAILED %s, %d times: %s\n", name, n, what)
		}
	}
	c.kinds = map[string]*measured{}
}

// percentiles are p50, p95, p99 and the slowest.
func percentiles(times []time.Duration) [4]time.Duration {
	if len(times) == 0 {
		return [4]time.Duration{}
	}
	sorted := slices.Sorted(slices.Values(times))
	at := func(p int) time.Duration { return sorted[(len(sorted)*p+99)/100-1] }
	return [4]time.Duration{at(50), at(95), at(99), sorted[len(sorted)-1]}
}
