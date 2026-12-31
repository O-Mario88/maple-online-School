package admissions

import (
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/network"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// consentOut is a family's consent to the school, as they gave it.
type consentOut struct {
	Purpose  string   `json:"purpose"`
	Channels []string `json:"channels"`
	Status   string   `json:"status"`
	At       string   `json:"at"`
}

// inquiryOut is an inquiry as the school sees it: contact details only on the channels the family authorised.
type inquiryOut struct {
	ID      int64             `json:"id"`
	Ref     string            `json:"ref"`
	Name    string            `json:"name"`
	Level   string            `json:"level"`
	Program string            `json:"program"`
	Date    string            `json:"date"`
	Stage   string            `json:"stage"`
	Consent *consentOut       `json:"consent"`
	Contact map[string]string `json:"contact"`
}

// released is what the family authorised the school to use to reach them: nothing unless their consent stands.
func released(i dbgen.SchoolInquiry) map[string]string {
	out := map[string]string{}
	if i.ConsentStatus.String != "granted" {
		return out
	}
	if slices.Contains(i.ConsentChannels, "phone") && i.Phone != "" {
		out["phone"] = i.Phone
	}
	if slices.Contains(i.ConsentChannels, "email") && i.Email != "" {
		out["email"] = i.Email
	}
	return out
}

func inquiry(i dbgen.SchoolInquiry) inquiryOut {
	out := inquiryOut{ID: i.ID, Ref: i.Ref, Name: i.Name, Level: i.Level, Program: i.Program, Stage: i.Stage,
		Date: i.CreatedAt.Time.Format("2006-01-02"), Contact: released(i)}
	if i.ConsentStatus.Valid {
		out.Consent = &consentOut{Purpose: i.ConsentPurpose.String, Channels: i.ConsentChannels, Status: i.ConsentStatus.String,
			At: i.ConsentAt.Time.UTC().Format("2006-01-02T15:04:05Z")}
	}
	return out
}

// applicationOut is an application a learner sent the school through the School Network. The recruitment page opens it.
type applicationOut struct {
	ID          int64  `json:"id"`
	Reference   string `json:"reference"`
	Name        string `json:"name"`
	ApplyingFor string `json:"applying_for"`
	Date        string `json:"date"`
	Status      string `json:"status"`
}

func applications(rows []dbgen.TermApplicationsRow) []applicationOut {
	out := make([]applicationOut, len(rows))
	for i, a := range rows {
		out[i] = applicationOut{ID: a.ID, Reference: network.Reference(a.ID), Name: a.Name, ApplyingFor: a.ApplyingFor,
			Date: a.SubmittedAt.Time.Format("2006-01-02"), Status: a.Status}
	}
	return out
}

type campaignOut struct {
	ID           int64   `json:"id"`
	Title        string  `json:"title"`
	Sub          string  `json:"sub"`
	Status       string  `json:"status"`
	Views        int32   `json:"views"`
	Interested   int32   `json:"interested"`
	Applications int32   `json:"applications"`
	Photo        *string `json:"photo"`
}

func campaign(c dbgen.SchoolCampaign) campaignOut {
	out := campaignOut{ID: c.ID, Title: c.Title, Sub: c.Sub, Status: c.Status, Views: c.Views, Interested: c.Interested, Applications: c.Applications}
	if c.PhotoKey.Valid && site.ValidAssetKey(c.PhotoKey.String) {
		u := site.AssetURL(c.PhotoKey.String)
		out.Photo = &u
	}
	return out
}

// chosenTerm is the term the page asked for (?term=), else the active term, else the newest; and the term before it.
func chosenTerm(r *http.Request, terms []dbgen.AdmissionsTermsRow) (dbgen.AdmissionsTermsRow, *dbgen.AdmissionsTermsRow, bool) {
	at := -1
	if raw := r.URL.Query().Get("term"); raw != "" {
		id, err := strconv.ParseInt(raw, 10, 64)
		if err != nil {
			return dbgen.AdmissionsTermsRow{}, nil, false
		}
		at = slices.IndexFunc(terms, func(t dbgen.AdmissionsTermsRow) bool { return t.ID == id })
		if at < 0 {
			return dbgen.AdmissionsTermsRow{}, nil, false
		}
	} else if at = slices.IndexFunc(terms, func(t dbgen.AdmissionsTermsRow) bool { return t.IsActive }); at < 0 {
		at = 0
	}
	if at+1 < len(terms) {
		return terms[at], &terms[at+1], true
	}
	return terms[at], nil, true
}

type nowBefore struct {
	Now    int64 `json:"now"`
	Before int64 `json:"before"`
}

type step struct {
	Key   string `json:"key"`
	Count int64  `json:"count"`
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	terms, err := h.q.AdmissionsTerms(ctx, school)
	if err != nil {
		serverError(w, "terms", err)
		return
	}
	if len(terms) == 0 {
		httpx.WriteError(w, http.StatusConflict, "no_term", "Add the school's terms first: admissions are counted by term.")
		return
	}
	cur, prev, ok := chosenTerm(r, terms)
	if !ok {
		notFound(w)
		return
	}
	now, list, err := h.figuresFor(ctx, school, cur)
	if err != nil {
		serverError(w, "figures", err)
		return
	}
	before := figures{}
	if prev != nil {
		if before, _, err = h.figuresFor(ctx, school, *prev); err != nil {
			serverError(w, "earlier figures", err)
			return
		}
	}
	camps, err := h.q.SchoolCampaigns(ctx, school)
	if err != nil {
		serverError(w, "campaigns", err)
		return
	}
	viewer, err := h.q.AdmissionsPersonName(ctx, identity.UserFrom(ctx).ID)
	if err != nil {
		serverError(w, "viewer", err)
		return
	}
	apps, err := h.q.TermApplications(ctx, dbgen.TermApplicationsParams{SchoolID: school, Starts: cur.StartDate, Ends: cur.EndDate})
	if err != nil {
		serverError(w, "applications", err)
		return
	}
	out := pageOut(school, viewer, terms, cur.ID, now, before, list, camps)
	out["applications"] = applications(apps)
	httpx.WriteJSON(w, http.StatusOK, out)
}

func pageOut(school int64, viewer string, terms []dbgen.AdmissionsTermsRow, chosen int64, now, before figures,
	list []dbgen.SchoolInquiry, camps []dbgen.SchoolCampaign) map[string]any {
	ts := make([]term, len(terms))
	for i, t := range terms {
		ts[i] = term{ID: t.ID, Name: t.Name, Active: t.IsActive}
	}
	kpis := map[string]nowBefore{}
	for _, k := range kpiKeys {
		kpis[k] = nowBefore{Now: now[k], Before: before[k]}
	}
	stages := map[string]int64{}
	for _, s := range Pipeline {
		stages[s] = now["stage:"+s]
	}
	funnel := make([]step, len(funnelKeys))
	for i, k := range funnelKeys {
		funnel[i] = step{Key: k, Count: now[k]}
	}
	inqs := make([]inquiryOut, len(list))
	for i, q := range list {
		inqs[i] = inquiry(q)
	}
	cs := make([]campaignOut, len(camps))
	for i, c := range camps {
		cs[i] = campaign(c)
	}
	return map[string]any{
		"school": school, "viewer": viewer, "terms": ts, "term": chosen, "kpis": kpis, "stage_totals": stages,
		"funnel": funnel, "unique_visitors": nowBefore{Now: now["unique_visitors"], Before: before["unique_visitors"]},
		"inquiries": inqs, "campaigns": cs,
	}
}

func userRef(id int64) pgtype.Int8 { return pgtype.Int8{Int64: id, Valid: true} }

// growthPage is School Growth for a term (?term=, else the active term): its figures and the term before's, the
// admissions funnel, the six-month trend, why families were shown the school, the profile's sections, the insights
// and the school's campaigns.
func (h *Handler) growthPage(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	terms, err := h.q.AdmissionsTerms(ctx, school)
	if err != nil {
		serverError(w, "terms", err)
		return
	}
	if len(terms) == 0 {
		httpx.WriteError(w, http.StatusConflict, "no_term", "Add the school's terms first: growth is counted by term.")
		return
	}
	cur, prev, ok := chosenTerm(r, terms)
	if !ok {
		notFound(w)
		return
	}
	today := time.Now().UTC()
	months := TrendMonths(cur, today)
	adm, _, err := h.figuresFor(ctx, school, cur)
	if err != nil {
		serverError(w, "admissions figures", err)
		return
	}
	g, err := h.growthFigures(ctx, school, cur, months)
	if err != nil {
		serverError(w, "growth figures", err)
		return
	}
	admBefore, gBefore := figures{}, figures{}
	if prev != nil {
		if admBefore, _, err = h.figuresFor(ctx, school, *prev); err != nil {
			serverError(w, "earlier admissions figures", err)
			return
		}
		if gBefore, err = h.growthFigures(ctx, school, *prev, nil); err != nil {
			serverError(w, "earlier growth figures", err)
			return
		}
	}
	profiles, err := h.q.GrowthProfile(ctx, school)
	if err != nil {
		serverError(w, "profile", err)
		return
	}
	camps, err := h.q.SchoolCampaigns(ctx, school)
	if err != nil {
		serverError(w, "campaigns", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, growthOut(school, terms, cur.ID, months, merge(adm, g), merge(admBefore, gBefore), profiles, camps, today))
}

// merge is the admissions measures with School Growth's beside them; the two never share a measure name.
func merge(adm, g figures) figures {
	out := figures{}
	for k, v := range adm {
		out[k] = v
	}
	for k, v := range g {
		out[k] += v
	}
	return out
}

func growthOut(school int64, terms []dbgen.AdmissionsTermsRow, chosen int64, months []time.Time, now, before figures,
	profiles []dbgen.GrowthProfileRow, camps []dbgen.SchoolCampaign, today time.Time) map[string]any {
	ts := make([]term, len(terms))
	for i, t := range terms {
		ts[i] = term{ID: t.ID, Name: t.Name, Active: t.IsActive}
	}
	kpis := map[string]nowBefore{}
	for key, measure := range growthKpis {
		kpis[key] = nowBefore{Now: now[measure], Before: before[measure]}
	}
	funnel := make([]step, len(funnelKeys))
	for i, k := range funnelKeys {
		funnel[i] = step{Key: k, Count: now[k]}
	}
	var profile *dbgen.GrowthProfileRow
	if len(profiles) > 0 {
		profile = &profiles[0]
	}
	why := reasons(now)
	cs := make([]campaignOut, len(camps))
	for i, c := range camps {
		cs[i] = campaign(c)
	}
	return map[string]any{
		"school": school, "terms": ts, "term": chosen, "kpis": kpis, "funnel": funnel,
		"unique_visitors": nowBefore{Now: now["unique_visitors"], Before: before["unique_visitors"]},
		"trend":           trend(now, months), "reasons": why, "sections": sections(now, now),
		"insights": insights(profile, now, before, why, today), "campaigns": cs, "min_cohort": GrowthMinCohort,
	}
}
