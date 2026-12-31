package tutoring

// Times to book from a teacher's page (/@handle): the teacher publishes tutoring hours for each day of the week in
// their storefront editor, and their page offers the hours on the hour while a session still fits. A 1:1 takes its
// hour; a small group class keeps its hour open until its seats are gone. A learner books one and pays by mobile
// money or card when they book (payments.go): the session is booked at its time once the payment is approved.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	kindSlot  = "slot"
	kindGroup = "group"
	modeOne   = "one"
	modeGroup = "group"
	// daysAhead is how far ahead a time can be booked: the page shows the next few days, and a learner who kept it
	// open a while can still book what it showed.
	daysAhead = 14
)

var (
	errTimeTaken   = errors.New("that time isn't open")
	errUnknownMode = errors.New("unknown kind of session")
)

// OpenTime is an hour a teacher's page offers: whether a 1:1 can still be booked at it, and how many group seats are
// left (0 when the teacher runs no group class, or it is full or blocked).
type OpenTime struct {
	StartsAt       time.Time `json:"starts_at"`
	Time           string    `json:"time"`
	One            bool      `json:"one"`
	GroupSeatsLeft int       `json:"group_seats_left"`
	// Session is the teacher's own session at this time, booked at its price and length; nil for their hours.
	Session *SessionOffer `json:"session,omitempty"`
	session *session
}

// SessionOffer is what a time in the teacher's own session is booked as.
type SessionOffer struct {
	Title      string `json:"title"`
	PriceMinor int64  `json:"price_minor"`
	Minutes    int    `json:"minutes"`
}

// OpenDay is one day of a teacher's times, written in the teacher's time zone.
type OpenDay struct {
	Date  string     `json:"date"`
	Day   string     `json:"day"`
	Label string     `json:"label"`
	Times []OpenTime `json:"times"`
}

// Querier is a pool or a transaction.
type Querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// span is a day's tutoring hours, in minutes from midnight.
type span struct{ from, to int }

// offer is what a teacher offers at their times.
type offer struct {
	subject                  string
	available                bool
	onePrice, groupPrice     int64
	currency                 string
	oneMinutes, groupMinutes int
	groupSeats               int
	hours                    map[time.Weekday]span
	loc                      *time.Location
}

// taken is a booked session holding its time.
type taken struct {
	start, end time.Time
	group      bool
}

// session is a tutoring session the teacher created, with the places taken in it; subject is its title, which
// its bookings carry.
type session struct {
	id                int64
	group, open       bool
	start             time.Time
	minutes, seats    int
	price             int64
	currency, subject string
	takenSeats        int
}

func (s session) end() time.Time { return s.start.Add(time.Duration(s.minutes) * time.Minute) }

// seatsLeft is the places still free in the session.
func (s session) seatsLeft() int { return max(s.seats-s.takenSeats, 0) }

// sessionsBetween is the tutor's sessions overlapping from–to, with how many places are taken (invited, waiting
// for payment or booked).
func sessionsBetween(ctx context.Context, q Querier, tutor int64, from, to time.Time) ([]session, error) {
	rows, err := q.Query(ctx, `SELECT s.id, s.kind = 'group', s.open, s.starts_at, s.minutes, s.seats, s.price_minor, s.currency, s.title,
		(SELECT count(*) FROM tutor_bookings b WHERE b.session_id = s.id AND b.status IN ('invited', 'awaiting_payment', 'requested', 'booked'))
		FROM tutoring_sessions s JOIN tutor_profiles p ON p.user_id = s.tutor_id
		WHERE s.tutor_id = $1 AND s.starts_at < $3 AND s.starts_at + s.minutes * interval '1 minute' > $2 ORDER BY s.starts_at`, tutor, from, to)
	if err != nil {
		return nil, fmt.Errorf("tutor %d sessions: %w", tutor, err)
	}
	defer rows.Close()
	var out []session
	for rows.Next() {
		var x session
		if err := rows.Scan(&x.id, &x.group, &x.open, &x.start, &x.minutes, &x.seats, &x.price, &x.currency, &x.subject, &x.takenSeats); err != nil {
			return nil, err
		}
		x.currency = strings.TrimSpace(x.currency)
		out = append(out, x)
	}
	return out, rows.Err()
}

// schedule is what holds a tutor's time: bookings outside their own sessions, and the sessions.
type schedule struct {
	held     []taken
	sessions []session
}

func scheduleBetween(ctx context.Context, q Querier, tutor int64, from, to time.Time) (schedule, error) {
	held, err := busy(ctx, q, tutor, from, to)
	if err != nil {
		return schedule{}, err
	}
	sessions, err := sessionsBetween(ctx, q, tutor, from, to)
	if err != nil {
		return schedule{}, err
	}
	for _, x := range sessions {
		held = append(held, taken{start: x.start, end: x.end()})
	}
	return schedule{held: held, sessions: sessions}, nil
}

// dayHours is one day of the hours the storefront editor saves.
type dayHours struct {
	Day       string  `json:"day"`
	Start     *string `json:"start"`
	End       *string `json:"end"`
	Available bool    `json:"available"`
}

var weekdays = map[string]time.Weekday{"Sun": time.Sunday, "Mon": time.Monday, "Tue": time.Tuesday, "Wed": time.Wednesday,
	"Thu": time.Thursday, "Fri": time.Friday, "Sat": time.Saturday}

// clock reads "3:00 PM" as minutes from midnight.
func clock(s *string) (int, bool) {
	if s == nil {
		return 0, false
	}
	t, err := time.Parse("3:04 PM", strings.TrimSpace(*s))
	if err != nil {
		return 0, false
	}
	return t.Hour()*60 + t.Minute(), true
}

// hoursOf reads the editor's hours; a day without both times, or marked unavailable, has none.
func hoursOf(raw []byte) (map[time.Weekday]span, error) {
	out := map[time.Weekday]span{}
	if len(raw) == 0 {
		return out, nil
	}
	var days []dayHours
	if err := json.Unmarshal(raw, &days); err != nil {
		return nil, err
	}
	for _, d := range days {
		wd, ok := weekdays[d.Day]
		from, okFrom := clock(d.Start)
		to, okTo := clock(d.End)
		if ok && d.Available && okFrom && okTo && to > from {
			out[wd] = span{from, to}
		}
	}
	return out, nil
}

func loadOffer(ctx context.Context, q Querier, tutor int64) (offer, error) {
	var (
		o                        offer
		groupPrice               pgtype.Int8
		groupMinutes, groupSeats pgtype.Int4
		zone                     string
		raw                      []byte
	)
	err := q.QueryRow(ctx, `SELECT p.subject, p.available, p.price_minor, p.currency, p.session_minutes, p.group_price_minor,
		p.group_minutes, p.group_seats, COALESCE(u.time_zone, ''), s.editor_config -> 'tutoring_hours'
		FROM tutor_profiles p JOIN accounts_user u ON u.id = p.user_id AND u.is_active
		LEFT JOIN teacher_storefronts s ON s.user_id = p.user_id WHERE p.user_id = $1`, tutor).Scan(
		&o.subject, &o.available, &o.onePrice, &o.currency, &o.oneMinutes, &groupPrice, &groupMinutes, &groupSeats, &zone, &raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return offer{}, errNoTutor
	}
	if err != nil {
		return offer{}, fmt.Errorf("tutor %d: %w", tutor, err)
	}
	o.currency = strings.TrimSpace(o.currency)
	if groupPrice.Valid {
		o.groupPrice, o.groupMinutes, o.groupSeats = groupPrice.Int64, int(groupMinutes.Int32), int(groupSeats.Int32)
	}
	o.loc = kampala
	if zone != "" {
		if loc, err := time.LoadLocation(zone); err == nil {
			o.loc = loc
		}
	}
	if o.hours, err = hoursOf(raw); err != nil {
		return offer{}, fmt.Errorf("tutor %d hours: %w", tutor, err)
	}
	return o, nil
}

// busy is the sessions holding the tutor's time between from and to.
func busy(ctx context.Context, q Querier, tutor int64, from, to time.Time) ([]taken, error) {
	rows, err := q.Query(ctx, `SELECT starts_at, minutes, kind FROM tutor_bookings
		WHERE tutor_id = $1 AND session_id IS NULL AND starts_at IS NOT NULL AND status IN ('awaiting_payment', 'requested', 'booked')
		  AND starts_at < $3 AND starts_at + minutes * interval '1 minute' > $2`, tutor, from, to)
	if err != nil {
		return nil, fmt.Errorf("tutor %d sessions: %w", tutor, err)
	}
	defer rows.Close()
	var out []taken
	for rows.Next() {
		var (
			start   time.Time
			minutes int
			kind    string
		)
		if err := rows.Scan(&start, &minutes, &kind); err != nil {
			return nil, err
		}
		out = append(out, taken{start: start, end: start.Add(time.Duration(minutes) * time.Minute), group: kind == kindGroup})
	}
	return out, rows.Err()
}

// overlaps is whether a held session overlaps minutes from t; a group seat at t itself doesn't count when
// groupAtT is allowed (more learners may join that class).
func overlaps(held []taken, t time.Time, minutes int, groupAtT bool) bool {
	end := t.Add(time.Duration(minutes) * time.Minute)
	for _, b := range held {
		if b.start.Before(end) && b.end.After(t) && !(groupAtT && b.group && b.start.Equal(t)) {
			return true
		}
	}
	return false
}

// at is what can still be booked at the hour t, minute minutes after midnight, on a day with these hours.
func (o offer) at(t time.Time, minute int, h span, held []taken) OpenTime {
	out := OpenTime{StartsAt: t, Time: t.In(o.loc).Format("3:04 PM")}
	out.One = minute+o.oneMinutes <= h.to && !overlaps(held, t, o.oneMinutes, false)
	if o.groupSeats > 0 && minute+o.groupMinutes <= h.to && !overlaps(held, t, o.groupMinutes, true) {
		seats := o.groupSeats
		for _, b := range held {
			if b.group && b.start.Equal(t) {
				seats--
			}
		}
		out.GroupSeatsLeft = max(seats, 0)
	}
	return out
}

// shortest is the shortest session the teacher offers, which decides the last hour of a day.
func (o offer) shortest() int {
	if o.groupSeats > 0 && o.groupMinutes < o.oneMinutes {
		return o.groupMinutes
	}
	return o.oneMinutes
}

// day is the times on the day that starts at midnight (in the teacher's zone), leaving out hours that have passed:
// the hours on the hour, and the teacher's own open sessions in their place.
func (o offer) day(midnight, now time.Time, sc schedule) OpenDay {
	out := OpenDay{Date: midnight.Format(time.DateOnly), Day: midnight.Format("Mon"), Label: midnight.Format("Jan 2"), Times: []OpenTime{}}
	if !o.available {
		return out
	}
	next := midnight.AddDate(0, 0, 1)
	own := map[int64]OpenTime{}
	for i, x := range sc.sessions {
		if x.open && x.start.After(now) && !x.start.Before(midnight) && x.start.Before(next) {
			t := OpenTime{StartsAt: x.start, Time: x.start.In(o.loc).Format("3:04 PM"), session: &sc.sessions[i],
				Session: &SessionOffer{Title: x.subject, PriceMinor: x.price, Minutes: x.minutes}}
			if x.group {
				t.GroupSeatsLeft = x.seatsLeft()
			} else {
				t.One = x.seatsLeft() > 0
			}
			own[x.start.Unix()] = t
			out.Times = append(out.Times, t)
		}
	}
	if h, ok := o.hours[midnight.Weekday()]; ok {
		for m := h.from; m+o.shortest() <= h.to; m += 60 {
			t := midnight.Add(time.Duration(m) * time.Minute)
			if _, mine := own[t.Unix()]; t.After(now) && !mine {
				out.Times = append(out.Times, o.at(t, m, h, sc.held))
			}
		}
	}
	slices.SortFunc(out.Times, func(a, b OpenTime) int { return a.StartsAt.Compare(b.StartsAt) })
	return out
}

// OpenDays is the tutor's times for n days from tomorrow, in their time zone.
func OpenDays(ctx context.Context, q Querier, tutor int64, now time.Time, n int) ([]OpenDay, error) {
	o, err := loadOffer(ctx, q, tutor)
	if err != nil {
		return nil, err
	}
	local := now.In(o.loc)
	first := time.Date(local.Year(), local.Month(), local.Day()+1, 0, 0, 0, 0, o.loc)
	sc, err := scheduleBetween(ctx, q, tutor, first, first.AddDate(0, 0, n))
	if err != nil {
		return nil, err
	}
	out := make([]OpenDay, 0, n)
	for i := range n {
		out = append(out, o.day(first.AddDate(0, 0, i), now, sc))
	}
	return out, nil
}

// Group is a teacher's small group class: its price, length and seats.
type Group struct {
	PriceMinor int64 `json:"price_minor"`
	Minutes    int   `json:"minutes"`
	Seats      int   `json:"seats"`
}

// GroupClass is the tutor's group class, or nil when they run none.
func GroupClass(ctx context.Context, q Querier, tutor int64) (*Group, error) {
	o, err := loadOffer(ctx, q, tutor)
	if errors.Is(err, errNoTutor) || (err == nil && o.groupSeats == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &Group{PriceMinor: o.groupPrice, Minutes: o.groupMinutes, Seats: o.groupSeats}, nil
}

// TimeBooking is a learner booking one of a tutor's times.
type TimeBooking struct {
	Learner, Tutor int64
	Mode           string // "one" or "group"
	StartsAt       time.Time
	Key            string
	Pay            Pay
}

// openAt is the time if it is still open for the mode, in the caller's transaction (the tutor is locked).
func openAt(ctx context.Context, q Querier, o offer, tutor int64, mode string, at, now time.Time) (OpenTime, error) {
	if !at.After(now) || at.After(now.AddDate(0, 0, daysAhead)) {
		return OpenTime{}, errTimeTaken
	}
	local := at.In(o.loc)
	midnight := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, o.loc)
	sc, err := scheduleBetween(ctx, q, tutor, midnight, midnight.AddDate(0, 0, 1))
	if err != nil {
		return OpenTime{}, err
	}
	for _, t := range o.day(midnight, now, sc).Times {
		if t.StartsAt.Equal(at) && ((mode == modeOne && t.One) || (mode == modeGroup && t.GroupSeatsLeft > 0)) {
			return t, nil
		}
	}
	return OpenTime{}, errTimeTaken
}

// BookTime books the time, waiting for the learner's payment, and sends the payment to its provider. created is
// false when the same key booked before (that booking comes back, and nothing is charged again).
func (s *PostgresStore) BookTime(ctx context.Context, in TimeBooking) (Booking, bool, error) {
	if in.Mode != modeOne && in.Mode != modeGroup {
		return Booking{}, false, errUnknownMode
	}
	pay, err := in.Pay.Clean()
	if err != nil {
		return Booking{}, false, err
	}
	var id int64
	created := false
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		if err := q.LockWalletOwner(ctx, in.Learner); err != nil {
			return fmt.Errorf("lock learner: %w", err)
		}
		var err error
		if id, err = q.BookingByKey(ctx, dbgen.BookingByKeyParams{LearnerID: in.Learner, IdempotencyKey: in.Key}); err == nil {
			return nil
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("check key: %w", err)
		}
		// One booking at a time per tutor, so two learners can't take the same hour.
		if _, err := tx.Exec(ctx, `SELECT 1 FROM tutor_profiles WHERE user_id = $1 FOR UPDATE`, in.Tutor); err != nil {
			return fmt.Errorf("lock tutor: %w", err)
		}
		o, err := loadOffer(ctx, tx, in.Tutor)
		if err != nil {
			return err
		}
		if !o.available {
			return errNoTutor
		}
		t, err := openAt(ctx, tx, o, in.Tutor, in.Mode, in.StartsAt, time.Now())
		if err != nil {
			return err
		}
		kind, price, minutes, currency, subject := kindSlot, o.onePrice, o.oneMinutes, o.currency, o.subject
		if in.Mode == modeGroup {
			kind, price, minutes = kindGroup, o.groupPrice, o.groupMinutes
		}
		var inSession *int64
		if t.session != nil {
			// A place in the teacher's own session: its price, length and title.
			price, minutes, currency, subject, inSession = t.session.price, t.session.minutes, t.session.currency, t.session.subject, &t.session.id
		}
		if err := tx.QueryRow(ctx, `INSERT INTO tutor_bookings (learner_id, tutor_id, subject, starts_at, minutes, price_minor, currency,
			status, idempotency_key, kind, session_id) VALUES ($1, $2, $3, $4, $5, $6, $7, 'awaiting_payment', $8, $9, $10) RETURNING id`,
			in.Learner, in.Tutor, subject, in.StartsAt, minutes, price, currency, in.Key, kind, inSession).Scan(&id); err != nil {
			return fmt.Errorf("create booking: %w", err)
		}
		created = true
		return addPayment(ctx, q, id, in.Learner, pay, price, currency)
	})
	if err != nil {
		return Booking{}, false, err
	}
	var chargeErr error
	if created {
		chargeErr = s.StartCharge(ctx, id)
	}
	out, err := s.booking(ctx, s.q, id)
	if err != nil {
		return Booking{}, false, err
	}
	return out, created, chargeErr
}

// bookedAtTime settles a paid booking of a time: it is booked, and the teacher and learner are told when.
func (s *PostgresStore) bookedAtTime(ctx context.Context, q *dbgen.Queries, b dbgen.LockBookingRow) error {
	if err := q.SetBookingStatus(ctx, dbgen.SetBookingStatusParams{ID: b.ID, Status: "booked"}); err != nil {
		return fmt.Errorf("book: %w", err)
	}
	out, err := s.booking(ctx, q, b.ID)
	if err != nil {
		return err
	}
	when := ""
	if out.StartsAt != nil {
		when = out.StartsAt.In(kampala).Format("Mon 2 Jan at 3:04 PM")
	}
	what := "a 1:1"
	if b.Kind == kindGroup {
		what = "a group class seat"
	}
	if err := inbox.Notify(ctx, q, b.TutorID, inbox.Note{Kind: "tutoring", Title: "Tutoring booked: " + b.Subject, Link: "/teach-live",
		Body: fmt.Sprintf("%s booked %s with you on %s.", out.LearnerName, what, when)}); err != nil {
		return err
	}
	return inbox.Notify(ctx, q, b.LearnerID, inbox.Note{Kind: "tutoring", Title: "Tutoring booked: " + b.Subject, Link: "/learn/live",
		Body: fmt.Sprintf("Your session with %s is booked for %s. Join it from Live Classes.", out.TutorName, when)})
}

func (h *Handler) bookTime(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	key := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if key == "" || len(key) > maxIdemKey {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send an Idempotency-Key header so a second tap can't book twice.")
		return
	}
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Booking a session is for learners.")
		return
	}
	var in struct {
		Tutor    int64     `json:"tutor"`
		Mode     string    `json:"mode"`
		StartsAt time.Time `json:"starts_at"`
		Pay
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Tutor <= 0 || in.StartsAt.IsZero() {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the tutor, the kind of session and its time.")
		return
	}
	b, created, err := h.store.BookTime(r.Context(), TimeBooking{Learner: user.ID, Tutor: in.Tutor, Mode: in.Mode,
		StartsAt: in.StartsAt, Key: key, Pay: in.Pay})
	switch {
	case errors.Is(err, errUnknownMode):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose a 1:1 or a group class.")
	case IsInvalidPay(err):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
	case errors.Is(err, errNoTutor):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That teacher isn't taking bookings right now.")
	case errors.Is(err, errTimeTaken):
		httpx.WriteError(w, http.StatusConflict, "time_taken", "That time isn't open any more. Pick another.")
	case paymentError(w, err):
	case created:
		httpx.WriteJSON(w, http.StatusAccepted, b)
	default:
		httpx.WriteJSON(w, http.StatusOK, b)
	}
}
