// Package command serves Maple Command's platform pages outside Finance (which the books package keeps): the school
// pipeline, the shared curriculum templates, the teacher verification queue, Trust & Safety, System Operations and Security. Only Maple's admins
// read or change them, and nothing here is cached.
package command

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const adminRole = "admin"

// eat is East Africa Time, the day Maple Command's pages are counted in.
var eat = time.FixedZone("EAT", 3*60*60)

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
	now         func() time.Time
	photos      Photos
}

// Photos gives people's photo links (media.PhotoLinks).
type Photos interface {
	Links(ctx context.Context, users []int64) (map[int64]string, error)
}

// WithPhotos shows the photo a teacher put on their application in the trust pages; without it, none is shown.
func (h *Handler) WithPhotos(p Photos) *Handler {
	h.photos = p
	return h
}

// applicantPhotos maps each Maple applicant with a profile photo to its link.
func (h *Handler) applicantPhotos(ctx context.Context, users []int64) (map[int64]string, error) {
	if h.photos == nil || len(users) == 0 {
		return map[int64]string{}, nil
	}
	links, err := h.photos.Links(ctx, users)
	if err != nil {
		return nil, fmt.Errorf("applicants' photos: %w", err)
	}
	return links, nil
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser, now: time.Now}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore, adminsOnly)
		r.Get(overviewPath, h.overview)
		r.Get(assistantPath, h.assistant)
		r.Get(institutionsPath, h.institutions)
		r.Post(institutionsPath, h.addSchool)
		r.Post(institutionsPath+"{ref}/advance/", h.advanceSchool)
		r.Get(curriculaPath, h.curricula)
		r.Post(curriculaPath, h.addCurriculum)
		r.Post(curriculaPath+"{code}/subjects/", h.addFrameworkSubject)
		r.Patch(curriculaPath+"{code}/subjects/{id}/", h.editFrameworkSubject)
		r.Post(curriculaPath+"{code}/clone/", h.cloneTemplate)
		r.Post(curriculaPath+"{code}/publish/", h.publishFramework)
		r.Get(trustQueuePath, h.trustQueue)
		r.Post(trustQueuePath+"approve/", h.approveScreenings)
		r.Post(trustQueuePath+"{ref}/decide/", h.decideScreening)
		r.Post(trustQueuePath+"{ref}/assign/", h.assignScreening)
		r.Post(trustQueuePath+"{ref}/notes/", h.noteScreening)
		r.Get(trustHubPath, h.trustHub)
		r.Post(trustHubPath+"applications/{ref}/decide/", h.decideHubApplication)
		r.Post(trustHubPath+"applications/{ref}/assign/", h.assignHubApplication)
		r.Post(trustHubPath+"applications/{ref}/notes/", h.noteHubApplication)
		r.Post(trustHubPath+"cases/{ref}/decide/", h.decideTrustCase)
		r.Get(opsPath, h.ops)
		r.Post(opsPath+"incidents/{ref}/advance/", h.advanceIncident)
		r.Post(opsPath+"jobs/retry/", h.retryFailedJobs)
		r.Get(securityPath, h.security)
		r.Post(securityPath+"alerts/{ref}/advance/", h.advanceAlert)
		r.Post(securityPath+"rls/run/", h.runRlsAudit)
		r.Get(auditPath, h.auditLog)
		r.Post(auditPath+"unmask/", h.revealAudit)
		r.Post(auditPath+"export/", h.exportAudit)
		r.Get(auditPath+"verify/", h.checkAudit)
		r.Get(supportPath, h.supportDesk)
		r.Post(supportPath+"tickets/{ref}/escalate/", h.escalateTicket)
		r.Post(supportPath+"tickets/{ref}/note/", h.noteTicket)
		r.Post(supportPath+"tickets/{ref}/reassign/", h.reassignTicket)
		r.Post(supportPath+"tickets/{ref}/close/", h.closeTicket)
		r.Get(privacyPath, h.privacyDesk)
		r.Post(privacyPath+"{ref}/approve/", h.approveRequest)
		r.Post(privacyPath+"{ref}/reject/", h.rejectRequest)
		r.Post(privacyPath+"{ref}/info/", h.askRequester)
		r.Post(privacyPath+"{ref}/verify/", h.verifyRequest)
		r.Get(commsPath+"messages/", h.commsDesk)
		r.Post(commsThreadsPath, h.startThread)
		r.Post(commsThreadsPath+"{ref}/messages/", h.writeMessage)
		r.Post(commsThreadsPath+"{ref}/reactions/", h.reactToMessage)
		r.Post(commsThreadsPath+"{ref}/read/", h.readThread)
		r.Post(commsThreadsPath+"{ref}/archive/", h.archiveThread)
		r.Post(commsThreadsPath+"{ref}/mute/", h.muteThread)
		r.Post(commsThreadsPath+"{ref}/tasks/", h.threadTask)
		r.Post(commsThreadsPath+"{ref}/meetings/", h.threadMeeting)
		r.Get(announcementsPath, h.announcements)
		r.Post(announcementsPath, h.createAnnouncement)
		r.Patch(announcementsPath+"{id}/", h.editAnnouncement)
		r.Post(announcementsPath+"{id}/publish/", h.publishAnnouncement)
		r.Post(announcementsPath+"{id}/schedule/", h.scheduleAnnouncement)
		r.Post(announcementsPath+"{id}/archive/", h.archiveAnnouncement)
		r.Post(announcementsPath+"{id}/duplicate/", h.duplicateAnnouncement)
		r.Get(broadcastsPath, h.broadcasts)
		r.Post(broadcastsPath, h.createBroadcast)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

func adminsOnly(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if identity.UserFrom(r.Context()).Role != adminRole {
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only Maple's admins use Maple Command.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// inTx runs fn in one transaction with the queries bound to it.
func (h *Handler) inTx(ctx context.Context, fn func(q *dbgen.Queries) error) error {
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error { return fn(dbgen.New(tx)) })
}

// refused is a rule the request broke; it answers with its own status and code.
type refused struct {
	status int
	code   string
	detail string
}

func (e refused) Error() string { return e.detail }

func fail(w http.ResponseWriter, what string, err error) {
	var no refused
	if errors.As(err, &no) {
		httpx.WriteError(w, no.status, no.code, no.detail)
		return
	}
	slog.Error("command: "+what, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// forwardOf is what a page brought forward from before its records, by measure and period.
type forwardOf map[[2]string]int64

func forwardFrom(rows []dbgen.MapleBroughtForwardRow) forwardOf {
	out := forwardOf{}
	for _, r := range rows {
		out[[2]string{r.Measure, r.Period}] = r.Amount
	}
	return out
}

func (f forwardOf) get(measure, period string) int64 { return f[[2]string{measure, period}] }

// allPeriods is the period of a figure brought forward that isn't tied to a month.
const allPeriods = "all"
