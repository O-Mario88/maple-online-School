package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	bellSpread    = 30 * time.Second // how long a school takes to open Maple after the bell
	handInSpread  = 10 * time.Second // how long a class takes to hand in once the teacher says so
	signInSpread  = 5 * time.Second
	reportSpread  = 30 * time.Second
	cardsAtOnce   = 8
	queueLongest  = 25 * time.Minute
	queueLook     = time.Second
	assignmentMax = 20
)

// day is a busy school day, part by part.
type day struct {
	school school
	pool   *pgxpool.Pool
	client *client
}

func (d *day) run(ctx context.Context, only string) error {
	parts := []struct {
		word, name string
		do         func(context.Context) error
	}{
		{"bell", "The bell rings: every learner opens Maple within 30 seconds, and one class signs in", d.bell},
		{"hand-in", "Every class hands in within 10 seconds", d.handIn},
		{"marking", "Every teacher marks at once", d.marking},
		{"reports", "Report cards are made while parents open their pages", d.reports},
	}
	if err := d.setWork(ctx); err != nil {
		return fmt.Errorf("set the work: %w", err)
	}
	d.quiet(ctx, "before")
	for _, p := range parts {
		if only != "" && !strings.Contains(","+only+",", ","+p.word+",") {
			continue
		}
		began := time.Now()
		if err := p.do(ctx); err != nil {
			return fmt.Errorf("%s: %w", p.word, err)
		}
		d.client.report(p.name, time.Since(began))
		if err := d.queue(ctx); err != nil {
			return fmt.Errorf("%s: %w", p.word, err)
		}
		d.quiet(ctx, "after")
	}
	return nil
}

// spread runs each of n within window of one another, evenly.
func spread(n int, window time.Duration, do func(i int)) {
	var wg sync.WaitGroup
	for i := range n {
		wg.Go(func() {
			time.Sleep(window * time.Duration(i) / time.Duration(n))
			do(i)
		})
	}
	wg.Wait()
}

func get(name, path string) call { return call{name: name, method: http.MethodGet, path: path} }

func (d *day) setWork(ctx context.Context) error {
	for i := range d.school.classes {
		c := &d.school.classes[i]
		code, body := d.client.do(ctx, c.mathsTeacher, call{name: "set an assignment", method: http.MethodPost, path: "assessments/assessment/", want: []int{http.StatusCreated},
			body: map[string]any{"title": fmt.Sprintf("Load check %d", i+1), "instructions": "Show your working.", "max_score": "20", "is_published": true,
				"due_at": time.Now().Add(48 * time.Hour).Format(time.RFC3339), "builder_config": map[string]any{"format": "homework", "class_ids": []int64{}, "school_class_ids": []int64{c.maths}}}})
		var made struct {
			ID int64 `json:"id"`
		}
		if err := json.Unmarshal(body, &made); code != http.StatusCreated || err != nil || made.ID == 0 {
			return fmt.Errorf("class %d: %d %.300s", i+1, code, body)
		}
		c.assignment = made.ID
	}
	d.client.kinds = map[string]*measured{}
	return nil
}

func home() []call {
	today := time.Now().Format(time.DateOnly)
	return []call{
		{name: "activity/", method: http.MethodPut, path: "activity/", body: map[string]any{"area": "", "platform": "web", "missed": 0}, want: []int{http.StatusNoContent}},
		get("auth/me/", "auth/me/"), get("access/", "access/?payer=learner"), get("learner/workspaces/", "learner/workspaces/"),
		get("inbox/summary/", "inbox/summary/"), get("messages/threads/", "messages/threads/"), get("lessons/lesson/", "lessons/lesson/"),
		get("assessments/submission/", "assessments/submission/"), get("grading/records/", "grading/records/"), get("inbox/", "inbox/"),
		get("open-classes/", "open-classes/?from="+today+"&to="+today), get("assessments/assessment/", "assessments/assessment/"),
		get("grading/subjects/", "grading/subjects/"), get("learner/home/", "learner/home/"),
		get("live-sessions/live-session/", "live-sessions/live-session/"), get("learner/subjects/", "learner/subjects/"),
	}
}

func (d *day) bell(ctx context.Context) error {
	var wg sync.WaitGroup
	wg.Go(func() {
		spread(learnersAClass, signInSpread, func(i int) {
			d.client.do(ctx, 0, call{name: "auth/token/ (sign in)", method: http.MethodPost, path: "auth/token/", body: map[string]string{"email": d.school.emails[i], "password": signInPassword}})
		})
	})
	wg.Go(func() {
		spread(len(d.school.learners), bellSpread, func(i int) { d.client.page(ctx, d.school.learners[i], "a learner's home", home()) })
	})
	wg.Wait()
	return nil
}

func (d *day) handIn(ctx context.Context) error {
	type pupil struct{ user, assignment int64 }
	var pupils []pupil
	for _, c := range d.school.classes {
		for _, l := range c.learners {
			pupils = append(pupils, pupil{l, c.assignment})
		}
	}
	spread(len(pupils), handInSpread, func(i int) {
		p := pupils[i]
		path := fmt.Sprintf("learner/assignments/%d/", p.assignment)
		_, body := d.client.do(ctx, p.user, get("open the assignment", path+"work/"))
		words := map[string]any{"solution": strings.Repeat("Cost is 25,000 and income is 30,000. ", 20), "final_answer": "The profit is 5,000."}
		_, body = d.client.do(ctx, p.user, call{name: "save the work", method: http.MethodPut, path: path + "work/", body: words, headers: readVersion(body)})
		send := call{name: "hand in", method: http.MethodPost, path: path + "submit/", body: words, headers: readVersion(body), want: []int{http.StatusCreated}}
		d.client.do(ctx, p.user, send)
		if i%10 == 0 { // one in ten has a weak connection and sends it again
			send.name, send.want = "hand in again", []int{http.StatusOK}
			d.client.do(ctx, p.user, send)
		}
	})
	var kept, learners int
	if err := d.pool.QueryRow(ctx, `SELECT count(*), count(DISTINCT (assessment_id, student_id)) FROM assessments_submission WHERE assessment_id = ANY($1) AND status <> 'draft'`,
		d.assignments()).Scan(&kept, &learners); err != nil {
		return fmt.Errorf("count what was handed in: %w", err)
	}
	fmt.Printf("\n%d learners handed in; %d hand-ins kept, for %d learners\n", len(pupils), kept, learners)
	return nil
}

func readVersion(body []byte) map[string]string {
	var work struct {
		Version string `json:"version"`
	}
	if json.Unmarshal(body, &work) != nil || work.Version == "" {
		return nil
	}
	return map[string]string{"If-Match": `"` + work.Version + `"`}
}

func (d *day) assignments() []int64 {
	out := make([]int64, 0, len(d.school.classes))
	for _, c := range d.school.classes {
		out = append(out, c.assignment)
	}
	return out
}

func (d *day) marking(ctx context.Context) error {
	var wg sync.WaitGroup
	for _, c := range d.school.classes {
		wg.Go(func() {
			d.client.do(ctx, c.mathsTeacher, get("the grading page", "teacher/grading/"))
			rows, err := d.pool.Query(ctx, `SELECT id FROM assessments_submission WHERE assessment_id = $1 AND status <> 'draft' ORDER BY id`, c.assignment)
			if err != nil {
				d.client.note("find the class's work", 0, err.Error())
				return
			}
			var work []int64
			for rows.Next() {
				var id int64
				if err := rows.Scan(&id); err != nil {
					d.client.note("find the class's work", 0, err.Error())
				}
				work = append(work, id)
			}
			rows.Close()
			for n, id := range work {
				d.client.do(ctx, c.mathsTeacher, call{name: "mark one learner's work", method: http.MethodPut, path: fmt.Sprintf("teacher/grading/submissions/%d/", id),
					body: map[string]any{"score": 8 + n%(assignmentMax-8), "feedback": "Your costs are complete. Show how you found the percentage."}})
			}
		})
	}
	wg.Wait()
	var handed, marked int
	if err := d.pool.QueryRow(ctx, `SELECT count(*), count(*) FILTER (WHERE status = 'graded') FROM assessments_submission WHERE assessment_id = ANY($1) AND status <> 'draft'`,
		d.assignments()).Scan(&handed, &marked); err != nil {
		return fmt.Errorf("count what was marked: %w", err)
	}
	fmt.Printf("\n%d hand-ins, %d marked\n", handed, marked)
	return nil
}

func (d *day) reports(ctx context.Context) error {
	base := fmt.Sprintf("schools/%d/report-cards/", d.school.id)
	var wg sync.WaitGroup
	wg.Go(func() {
		spread(len(d.school.parents), reportSpread, func(i int) {
			d.client.page(ctx, d.school.parents[i], "a parent's home and academics", []call{get("family/frame/", "family/frame/"), get("family/home/", "family/home/"), get("family/academics/", "family/academics/")})
		})
	})
	slots := make(chan struct{}, cardsAtOnce)
	for _, c := range d.school.classes {
		wg.Go(func() {
			for n, subject := range d.school.subjects {
				marks := make([]map[string]any, 0, len(c.learners))
				for i, l := range c.learners {
					marks = append(marks, map[string]any{"student": l, "mark": 40 + (i*7+n*3)%60, "comment": "Keep going."})
				}
				d.client.do(ctx, d.school.head, call{name: "a class's marks in one subject", method: http.MethodPut, path: base + "marks/",
					body: map[string]any{"term": d.school.term, "class": c.stream, "subject": subject, "marks": marks}})
			}
			for _, l := range c.learners {
				slots <- struct{}{}
				d.client.do(ctx, d.school.head, get("one report card's PDF", fmt.Sprintf("%scards/%d.pdf?term=%d&class=%d", base, l, d.school.term, c.stream)))
				<-slots
			}
			d.client.do(ctx, d.school.head, get("the report cards page", fmt.Sprintf("%s?term=%d&class=%d", base, d.school.term, c.stream)))
		})
	}
	wg.Wait()
	return nil
}

// queue waits until the analytics have worked through what the part left them, and says how far behind they fell.
func (d *day) queue(ctx context.Context) error {
	began, oldest, most := time.Now(), time.Duration(0), 0
	for {
		var waiting int
		var age float64
		if err := d.pool.QueryRow(ctx, `SELECT count(*), COALESCE(extract(epoch FROM now() - min(occurred_at)), 0)::float8 FROM analytics_processing_events WHERE status = 'pending'`).Scan(&waiting, &age); err != nil {
			return fmt.Errorf("read the queue: %w", err)
		}
		most, oldest = max(most, waiting), max(oldest, time.Duration(age*float64(time.Second)))
		if waiting == 0 {
			break
		}
		if time.Since(began) > queueLongest {
			return errors.New("the analytics are still behind after 25 minutes")
		}
		time.Sleep(queueLook)
	}
	var failed int
	if err := d.pool.QueryRow(ctx, `SELECT count(*) FROM analytics_processing_events WHERE status IN ('quarantined', 'failed')`).Scan(&failed); err != nil {
		return fmt.Errorf("read the queue: %w", err)
	}
	fmt.Printf("\nQueue for the analytics: up to %d waiting, the oldest %.0fs; empty %.0fs after the part ended; %d given up on\n", most, oldest.Seconds(), time.Since(began).Seconds(), failed)
	return nil
}

// quiet times one learner's home with nothing else going on, so recovery can be seen.
func (d *day) quiet(ctx context.Context, when string) {
	times := make([]time.Duration, 0, 5)
	for range cap(times) {
		began := time.Now()
		d.client.page(ctx, d.school.learners[0], "alone", home())
		times = append(times, time.Since(began))
	}
	d.client.mu.Lock()
	d.client.kinds = map[string]*measured{}
	d.client.mu.Unlock()
	fmt.Printf("One learner's home alone, %s: %d ms\n", when, percentiles(times)[0].Milliseconds())
}
