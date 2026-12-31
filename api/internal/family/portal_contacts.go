package family

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/messages"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// Who the parent can write to (audit A26): the teachers of each child whose link their school has approved, and the
// school's leaders. Choosing one opens their conversation about the child, or a new one, which starts with the parent's
// first message.

// newKeyPrefix marks a conversation not started yet: "new-<member of staff>-<child>".
const newKeyPrefix = "new-"

// ParentContact is one person the parent can write to about one child.
type ParentContact struct {
	// Thread is the conversation it opens: the latest about the child, or one that starts when the parent writes.
	Thread string `json:"thread"`
	Name   string `json:"name"`
	// Detail is what they teach the child, and whether they are the class teacher, or their position.
	Detail string `json:"detail"`
	Child  string `json:"child"`
	School string `json:"school"`
	Avatar string `json:"avatar"`
	// Teaches is whether they teach the child; the others lead the school.
	Teaches bool `json:"teaches"`
}

func newKey(staff, child int64) string {
	return newKeyPrefix + strconv.FormatInt(staff, 10) + "-" + strconv.FormatInt(child, 10)
}

func newID(key string) (staff, child int64, ok bool) {
	rest, found := strings.CutPrefix(key, newKeyPrefix)
	a, b, both := strings.Cut(rest, "-")
	if !found || !both {
		return 0, 0, false
	}
	staff, err := strconv.ParseInt(a, 10, 64)
	if err != nil {
		return 0, 0, false
	}
	child, err = strconv.ParseInt(b, 10, 64)
	return staff, child, err == nil && staff > 0 && child > 0
}

// position is a leader's position as a label: "Head teacher".
func position(role string) string {
	_, name, _ := strings.Cut(roles.One(role), " ")
	return strings.ToUpper(name[:1]) + name[1:]
}

func (s *PostgresStore) loadContacts(ctx context.Context, parent int64) ([]ParentContact, error) {
	rows, err := s.pool.Query(ctx, `
		WITH kids AS (
		  SELECT DISTINCT sp.user_id AS child, su.full_name, m.institution_id AS school, i.name AS school_name
		    FROM parent_portal_parentstudentlink l
		    JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
		    JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
		    JOIN accounts_user su ON su.id = sp.user_id
		    JOIN institutions_institutionmembership m ON m.user_id = sp.user_id AND m.role = 'student' AND m.status = 'active'
		    JOIN institutions_institution i ON i.id = m.institution_id
		   WHERE pp.user_id = $1 AND l.consent_status = 'approved'),
		people AS (
		  SELECT k.child, k.full_name AS child_name, k.school, k.school_name, u.id AS staff, u.full_name, COALESCE(u.photo_key, '') AS photo,
		         (SELECT string_agg(DISTINCT COALESCE(NULLIF(isub.custom_name, ''), cs.name), ', ')
		            FROM classes_class c JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.student_id = k.child AND e.status = 'active'
		            JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
		            LEFT JOIN curriculum_subject cs ON cs.id = isub.subject_id
		           WHERE c.teacher_id = u.id AND c.institution_id = k.school) AS subjects,
		         EXISTS (SELECT 1 FROM classes_class c JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.student_id = k.child AND e.status = 'active'
		           WHERE c.teacher_id = u.id AND c.institution_id = k.school) AS teaches,
		         is_class_teacher_of(u.id, k.child, k.school) AS class_teacher,
		         (SELECT min(array_position($3::text[], m.role)) FROM institutions_institutionmembership m
		           WHERE m.user_id = u.id AND m.institution_id = k.school AND m.status = 'active') AS leads
		    FROM kids k JOIN accounts_user u ON u.is_active AND EXISTS (SELECT 1 FROM institutions_institutionmembership m
		           WHERE m.user_id = u.id AND m.institution_id = k.school AND m.status = 'active' AND m.role = ANY($2::text[])))
		SELECT staff, child, full_name, photo, COALESCE(subjects, ''), teaches, class_teacher, COALESCE(($3::text[])[leads], ''), child_name, school_name,
		       COALESCE((SELECT t.id FROM msg_threads t WHERE t.staff_id = people.staff AND t.student_id = people.child
		                  ORDER BY t.last_message_at DESC, t.id DESC LIMIT 1), 0)
		  FROM people
		 WHERE teaches OR leads IS NOT NULL
		 ORDER BY child_name, child, NOT teaches, NOT class_teacher, leads, full_name, staff`, parent, roles.Staff, roles.Leaders)
	if err != nil {
		return nil, fmt.Errorf("load who the parent can write to: %w", err)
	}
	defer rows.Close()
	out := []ParentContact{}
	for rows.Next() {
		var staff, child, thread int64
		var c ParentContact
		var photo, subjects, role string
		var classTeacher bool
		if err := rows.Scan(&staff, &child, &c.Name, &photo, &subjects, &c.Teaches, &classTeacher, &role, &c.Child, &c.School, &thread); err != nil {
			return nil, err
		}
		var parts []string
		if subjects != "" {
			parts = append(parts, subjects)
		}
		if classTeacher {
			parts = append(parts, "class teacher")
		}
		switch {
		case len(parts) > 0:
			c.Detail = strings.Join(parts, " · ")
			c.Detail = strings.ToUpper(c.Detail[:1]) + c.Detail[1:]
		case c.Teaches:
			c.Detail = "Teacher"
		default:
			c.Detail = position(role)
		}
		if photo != "" {
			c.Avatar = assetPath(photo)
		}
		c.Thread = newKey(staff, child)
		if thread > 0 {
			c.Thread = directKey(thread)
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// withContactTeachers adds the children's teachers to those the parent can message or meet, once each.
func withContactTeachers(teachers []ParentTeacherSummary, contacts []ParentContact) []ParentTeacherSummary {
	seen := map[string]bool{}
	for _, t := range teachers {
		seen[t.Name] = true
	}
	out := append([]ParentTeacherSummary{}, teachers...)
	for _, c := range contacts {
		if c.Teaches && !seen[c.Name] {
			seen[c.Name] = true
			out = append(out, ParentTeacherSummary{Name: c.Name, Detail: c.Detail + " • " + firstName(c.Child), Avatar: c.Avatar})
		}
	}
	return out
}

// startConversation sends the parent's first message to a teacher or leader about their child.
func (s *PostgresStore) startConversation(ctx context.Context, parent, staff, child int64, in SendParentMessageInput) (ParentChatMessage, error) {
	var name, childName string
	if err := s.pool.QueryRow(ctx, `SELECT p.full_name, c.full_name FROM accounts_user p, accounts_user c WHERE p.id = $1 AND c.id = $2`, parent, child).
		Scan(&name, &childName); errors.Is(err, pgx.ErrNoRows) {
		return ParentChatMessage{}, ErrNotFound
	} else if err != nil {
		return ParentChatMessage{}, fmt.Errorf("load names: %w", err)
	}
	approved := false
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM parent_portal_parentstudentlink l
		JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
		WHERE pp.user_id = $1 AND sp.user_id = $2 AND l.consent_status = 'approved')`, parent, child).Scan(&approved); err != nil {
		return ParentChatMessage{}, fmt.Errorf("check the parent: %w", err)
	}
	if !approved {
		return ParentChatMessage{}, ErrNotFound
	}
	id, err := messages.NewPostgresStore(s.pool).StartWithFile(ctx, parent, name, messages.NewThread{Student: child, Staff: staff,
		Subject: "About " + childName, Category: "academic", Body: strings.TrimSpace(in.Text)}, in.file())
	if errors.Is(err, messages.ErrBadTarget) || errors.Is(err, messages.ErrNotFound) {
		return ParentChatMessage{}, ErrNotFound
	}
	if err != nil {
		return ParentChatMessage{}, err
	}
	return s.lastSent(ctx, parent, id)
}
