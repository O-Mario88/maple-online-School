package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

func extractAssetURL(v any, prefix string, collected map[string]struct{}) string {
	switch x := v.(type) {
	case map[string]any:
		if rel, ok := x["$asset"].(string); ok && rel != "" {
			collected[rel] = struct{}{}
			return "/api/v1/site/assets/" + prefix + "/" + filepath.Base(rel)
		}
	case string:
		return x
	}
	return ""
}

func asString(v any) string {
	if s, ok := v.(string); ok {
		return s
	}
	return ""
}

func asInt(v any) int {
	switch n := v.(type) {
	case float64:
		return int(n)
	case int:
		return n
	case int64:
		return int(n)
	}
	return 0
}

func asFloat(v any) float64 {
	if f, ok := v.(float64); ok {
		return f
	}
	return 0
}

func asBool(v any) bool {
	if b, ok := v.(bool); ok {
		return b
	}
	return false
}

func asStrings(v any) []string {
	list, ok := v.([]any)
	if !ok {
		return []string{}
	}
	out := make([]string, 0, len(list))
	for _, it := range list {
		if s, ok := it.(string); ok {
			out = append(out, s)
		}
	}
	return out
}

func asInts(v any) []int32 {
	list, ok := v.([]any)
	if !ok {
		return []int32{}
	}
	out := make([]int32, 0, len(list))
	for _, it := range list {
		out = append(out, int32(asInt(it)))
	}
	return out
}

func uploadDesignAssets(ctx context.Context, pool *pgxpool.Pool, appRoot, prefix string, assets map[string]struct{}) (int, error) {
	if appRoot == "" {
		return 0, nil
	}
	uploaded := 0
	for rel := range assets {
		clean := strings.TrimPrefix(rel, "@/")
		data, err := os.ReadFile(filepath.Join(appRoot, clean))
		if err != nil {
			data, err = os.ReadFile(filepath.Join(appRoot, "src", clean))
		}
		if err != nil {
			continue
		}
		base := filepath.Base(clean)
		ct := "image/png"
		low := strings.ToLower(base)
		if strings.HasSuffix(low, ".jpg") || strings.HasSuffix(low, ".jpeg") {
			ct = "image/jpeg"
		} else if strings.HasSuffix(low, ".webp") {
			ct = "image/webp"
		}
		if _, err := pool.Exec(ctx, `
			INSERT INTO site_assets (key, content_type, bytes)
			VALUES ($1, $2, $3)
			ON CONFLICT (key) DO UPDATE SET content_type = EXCLUDED.content_type, bytes = EXCLUDED.bytes, updated_at = now()`,
			prefix+"/"+base, ct, data); err != nil {
			return uploaded, fmt.Errorf("store %s asset %s: %w", prefix, base, err)
		}
		uploaded++
	}
	return uploaded, nil
}

func seedLearnerSuite(ctx context.Context, pool *pgxpool.Pool, exported pagesExport, appRoot, learnerEmail string) (int, int, error) {
	lRaw, ok := exported.Pages["learner"]
	if !ok {
		return 0, 0, fmt.Errorf("pages export has no learner page")
	}
	var learnerMap map[string]any
	if err := json.Unmarshal(lRaw, &learnerMap); err != nil {
		return 0, 0, fmt.Errorf("parse learner export: %w", err)
	}
	var learnerID int64
	if err := pool.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, learnerEmail).Scan(&learnerID); err != nil {
		return 0, 0, fmt.Errorf("find learner %s: %w", learnerEmail, err)
	}

	assets := map[string]struct{}{}
	recordsSeeded := 0

	// Capture learner dashboard avatar if present.
	learnerAvatar := ""
	if dash, ok := learnerMap["dashboard"].(map[string]any); ok {
		learnerAvatar = extractAssetURL(dash["avatar"], "learner", assets)
	}

	// 1. Learning Passport (normalized records, real certificates, self-study)
	if pass, ok := learnerMap["passport"].(map[string]any); ok {
		code := asString(pass["id"])
		if code == "" {
			code = fmt.Sprintf("MLP-UG-2026-%06d", learnerID)
		}
		if _, err := pool.Exec(ctx, `
			INSERT INTO learner_passport_profiles (learner_user_id, passport_code)
			VALUES ($1, $2)
			ON CONFLICT (learner_user_id) DO UPDATE SET passport_code = EXCLUDED.passport_code, updated_at = now()`,
			learnerID, code); err != nil {
			return 0, 0, fmt.Errorf("seed passport profile: %w", err)
		}
		if recs, ok := pass["records"].([]any); ok {
			for i, raw := range recs {
				m, _ := raw.(map[string]any)
				if _, err := pool.Exec(ctx, `
					INSERT INTO learner_passport_records (learner_user_id, term_label, school_name, class_label, average_score, verified, sort_order)
					VALUES ($1, $2, $3, $4, $5, $6, $7)
					ON CONFLICT (learner_user_id, term_label) DO UPDATE SET
						school_name = EXCLUDED.school_name, class_label = EXCLUDED.class_label,
						average_score = EXCLUDED.average_score, verified = EXCLUDED.verified, sort_order = EXCLUDED.sort_order`,
					learnerID, asString(m["term"]), asString(m["school"]), asString(m["class"]),
					asInt(m["average"]), asBool(m["verified"]), i+1); err != nil {
					return 0, 0, fmt.Errorf("seed passport record: %w", err)
				}
				recordsSeeded++
			}
		}
		if certs, ok := pass["certificates"].([]any); ok {
			for i, raw := range certs {
				m, _ := raw.(map[string]any)
				cred := strings.ToUpper(strings.TrimSpace(asString(m["credential"])))
				if cred == "" {
					continue
				}
				issuedOn := "2026-08-01"
				if i > 0 {
					issuedOn = "2026-07-01"
				}
				if _, err := pool.Exec(ctx, `
					INSERT INTO certificates (code, holder_id, title, issuer, issued_on)
					VALUES ($1, $2, $3, $4, $5)
					ON CONFLICT (code) DO UPDATE SET
						holder_id = EXCLUDED.holder_id, title = EXCLUDED.title, issuer = EXCLUDED.issuer`,
					cred, learnerID, asString(m["title"]), asString(m["issuer"]), issuedOn); err != nil {
					return 0, 0, fmt.Errorf("seed passport certificate %s: %w", cred, err)
				}
				recordsSeeded++
			}
		}
		if ss, ok := pass["selfStudy"].([]any); ok {
			for i, raw := range ss {
				m, _ := raw.(map[string]any)
				if _, err := pool.Exec(ctx, `
					INSERT INTO learner_passport_self_study (learner_user_id, title, hours, completed, sort_order)
					VALUES ($1, $2, $3, $4, $5)
					ON CONFLICT (learner_user_id, title) DO UPDATE SET
						hours = EXCLUDED.hours, completed = EXCLUDED.completed, sort_order = EXCLUDED.sort_order`,
					learnerID, asString(m["title"]), asInt(m["hours"]), asBool(m["completed"]), i+1); err != nil {
					return 0, 0, fmt.Errorf("seed self-study: %w", err)
				}
				recordsSeeded++
			}
		}
	}

	// 2. Maple Shorts (published catalog rows)
	if shorts, ok := learnerMap["shorts"].([]any); ok {
		for _, raw := range shorts {
			m, _ := raw.(map[string]any)
			slug := asString(m["id"])
			if slug == "" {
				continue
			}
			if _, err := pool.Exec(ctx, `
				INSERT INTO maple_shorts (slug, teacher_name, title, subject, duration_seconds, likes_count, status)
				VALUES ($1, $2, $3, $4, $5, $6, 'published')
				ON CONFLICT (slug) DO UPDATE SET
					teacher_name = EXCLUDED.teacher_name, title = EXCLUDED.title,
					subject = EXCLUDED.subject, duration_seconds = EXCLUDED.duration_seconds,
					likes_count = EXCLUDED.likes_count, status = 'published'`,
				slug, asString(m["teacher"]), asString(m["title"]), asString(m["subject"]),
				asInt(m["seconds"]), asInt(m["likes"])); err != nil {
				return 0, 0, fmt.Errorf("seed learner short %s: %w", slug, err)
			}
			recordsSeeded++
		}
	}

	// 3. Learner Projects (projects, tasks, attachments, discussions + icons)
	if projPage, ok := learnerMap["projectsPage"].(map[string]any); ok {
		// Collect shared project page icon assets into site_assets.
		extractAssetURL(projPage["pageIcon"], "learner", assets)
		extractAssetURL(projPage["subjectIcon"], "learner", assets)
		extractAssetURL(projPage["teacherPhoto"], "learner", assets)
		for _, bagKey := range []string{"statIcons", "raceIcons", "sectionIcons"} {
			if bag, ok := projPage[bagKey].(map[string]any); ok {
				for _, v := range bag {
					extractAssetURL(v, "learner", assets)
				}
			}
		}
		if compIcons, ok := projPage["compIcons"].([]any); ok {
			for _, v := range compIcons {
				extractAssetURL(v, "learner", assets)
			}
		}

		if projects, ok := projPage["projects"].([]any); ok {
			for idx, raw := range projects {
				p, _ := raw.(map[string]any)
				slug := asString(p["id"])
				if slug == "" {
					continue
				}
				obj, _ := p["objectives"].(map[string]any)
				race, hasRace := p["race"].(map[string]any)
				comp, _ := p["competency"].(map[string]any)
				fb, _ := p["feedback"].(map[string]any)

				var projID int64
				if err := pool.QueryRow(ctx, `
					INSERT INTO learner_projects (
						learner_user_id, slug, title, subject, status, date_label, progress,
						team_label, milestones_done, milestones_total,
						thumb_asset, hero_asset, card_summary, description,
						obj_knowledge, obj_skills, obj_values, skills, instructions,
						has_race, race_relevance, race_accuracy, race_coherence, race_excellence,
						comp_kusva, comp_skills, comp_profile,
						feedback_teacher, feedback_date, feedback_text, sort_order
					) VALUES (
						$1, $2, $3, $4, $5, $6, $7,
						$8, $9, $10,
						$11, $12, $13, $14,
						$15, $16, $17, $18, $19,
						$20, $21, $22, $23, $24,
						$25, $26, $27,
						$28, $29, $30, $31
					)
					ON CONFLICT (learner_user_id, slug) DO UPDATE SET
						title = EXCLUDED.title, subject = EXCLUDED.subject, status = EXCLUDED.status,
						date_label = EXCLUDED.date_label, progress = EXCLUDED.progress,
						team_label = EXCLUDED.team_label, milestones_done = EXCLUDED.milestones_done,
						milestones_total = EXCLUDED.milestones_total,
						thumb_asset = EXCLUDED.thumb_asset, hero_asset = EXCLUDED.hero_asset,
						card_summary = EXCLUDED.card_summary, description = EXCLUDED.description,
						sort_order = EXCLUDED.sort_order
					RETURNING id`,
					learnerID, slug, asString(p["title"]), asString(p["subject"]), asString(p["status"]),
					asString(p["date"]), asFloat(p["progress"]),
					asString(p["team"]), asInt(p["milestonesDone"]), func() int {
						if m := asInt(p["milestonesTotal"]); m > 0 {
							return m
						}
						return 4
					}(),
					extractAssetURL(p["thumb"], "learner", assets), extractAssetURL(p["hero"], "learner", assets),
					asString(p["card"]), asString(p["description"]),
					asString(obj["knowledge"]), asString(obj["skills"]), asString(obj["values"]),
					asStrings(p["skills"]), asStrings(p["instructions"]),
					hasRace, asInt(race["relevance"]), asInt(race["accuracy"]), asInt(race["coherence"]), asInt(race["excellence"]),
					asInts(comp["kusva"]), asInts(comp["skills"]), asInts(comp["profile"]),
					asString(fb["teacher"]), asString(fb["date"]), asString(fb["text"]), idx+1,
				).Scan(&projID); err != nil {
					return 0, 0, fmt.Errorf("seed project %s: %w", slug, err)
				}

				_, _ = pool.Exec(ctx, `DELETE FROM learner_project_tasks WHERE project_id = $1`, projID)
				if tasks, ok := p["tasks"].([]any); ok {
					for ti, tr := range tasks {
						tm, _ := tr.(map[string]any)
						_, _ = pool.Exec(ctx, `
							INSERT INTO learner_project_tasks (project_id, title, state, sort_order)
							VALUES ($1, $2, $3, $4)`, projID, asString(tm["title"]), asString(tm["state"]), ti+1)
					}
				}
				if idx == 0 {
					_, _ = pool.Exec(ctx, `DELETE FROM learner_project_attachments WHERE project_id = $1`, projID)
					if atts, ok := projPage["attachments"].([]any); ok {
						for ai, ar := range atts {
							am, _ := ar.(map[string]any)
							_, _ = pool.Exec(ctx, `
								INSERT INTO learner_project_attachments (project_id, title, meta, icon_asset, sort_order)
								VALUES ($1, $2, $3, $4, $5)`,
								projID, asString(am["title"]), asString(am["meta"]),
								extractAssetURL(am["icon"], "learner", assets), ai+1)
						}
					}
					_, _ = pool.Exec(ctx, `DELETE FROM learner_project_discussions WHERE project_id = $1`, projID)
					if disc, ok := projPage["discussion"].([]any); ok {
						for _, dr := range disc {
							dm, _ := dr.(map[string]any)
							_, _ = pool.Exec(ctx, `
								INSERT INTO learner_project_discussions (project_id, author_name, body, when_label)
								VALUES ($1, $2, $3, $4)`,
								projID, asString(dm["who"]), asString(dm["text"]), asString(dm["when"]))
						}
					}
				}
				recordsSeeded++
			}
		}
	}

	// 4. Study Squads (real squad tables + real accounts_user members)
	if sr, ok := learnerMap["squadRoom"].(map[string]any); ok {
		extractAssetURL(sr["headerIcon"], "learner", assets)
		for _, bagKey := range []string{"icons", "resourceIcons", "activityIcons"} {
			if bag, ok := sr[bagKey].(map[string]any); ok {
				for _, v := range bag {
					extractAssetURL(v, "learner", assets)
				}
			}
		}

		meKey := asString(sr["me"])
		if meKey == "" {
			meKey = "daniel"
		}
		peopleMap, _ := sr["people"].(map[string]any)
		memberUserIDs := map[string]int64{meKey: learnerID}
		memberNames := map[string]string{}
		memberAvatars := map[string]string{}

		for pKey, pRaw := range peopleMap {
			pm, _ := pRaw.(map[string]any)
			pName := asString(pm["name"])
			if pName == "" {
				pName = pKey
			}
			memberNames[pKey] = pName
			av := extractAssetURL(pm["face"], "learner", assets)
			if pKey == meKey && av == "" {
				av = learnerAvatar
			}
			memberAvatars[pKey] = av
			if pKey == meKey {
				continue
			}
			email := fmt.Sprintf("squad.%s@design.maple.test", pKey)
			var uid int64
			err := pool.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, email).Scan(&uid)
			if err != nil {
				if err := pool.QueryRow(ctx, `
					INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
					    whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
					VALUES ('!', false, $1, $2, 'UG', 'student', false, true, false, now(), true, now())
					ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
					RETURNING id`, email, pName).Scan(&uid); err != nil {
					return 0, 0, fmt.Errorf("create squad member %s: %w", pKey, err)
				}
			}
			memberUserIDs[pKey] = uid
		}

		if squads, ok := sr["squads"].([]any); ok {
			for sIdx, sRaw := range squads {
				sq, _ := sRaw.(map[string]any)
				slug := asString(sq["id"])
				if slug == "" {
					continue
				}
				goal, _ := sq["goal"].(map[string]any)
				streak, _ := sq["streak"].(map[string]any)
				act, _ := sq["activity"].(map[string]any)
				var squadID int64
				if err := pool.QueryRow(ctx, `
					INSERT INTO study_squads (
						slug, name, level_label, subject, icon_asset, join_code, moderator_name, tagline,
						goal_label, goal_done, goal_target, goal_days_left,
						streak_days, streak_week, questions_count, sessions_count, resources_count, messages_count, sort_order
					) VALUES (
						$1, $2, $3, $4, $5, $6, $7, $8,
						$9, $10, $11, $12,
						$13, $14, $15, $16, $17, $18, $19
					)
					ON CONFLICT (slug) DO UPDATE SET
						name = EXCLUDED.name, level_label = EXCLUDED.level_label, subject = EXCLUDED.subject,
						icon_asset = EXCLUDED.icon_asset, tagline = EXCLUDED.tagline,
						goal_label = EXCLUDED.goal_label, goal_done = EXCLUDED.goal_done,
						goal_target = EXCLUDED.goal_target, sort_order = EXCLUDED.sort_order
					RETURNING id`,
					slug, asString(sq["name"]), asString(sq["level"]), asString(sq["subject"]),
					extractAssetURL(sq["icon"], "learner", assets), asString(sq["code"]),
					asString(sq["moderator"]), asString(sq["tagline"]),
					asString(goal["label"]), asInt(goal["done"]), asInt(goal["target"]), asInt(goal["daysLeft"]),
					asInt(streak["days"]), asStrings(streak["week"]),
					asInt(act["questions"]), asInt(act["sessions"]), asInt(act["resources"]), asInt(act["messages"]),
					sIdx+1,
				).Scan(&squadID); err != nil {
					return 0, 0, fmt.Errorf("seed squad %s: %w", slug, err)
				}

				scoresMap, _ := sq["scores"].(map[string]any)
				for mi, mk := range asStrings(sq["members"]) {
					uid, ok := memberUserIDs[mk]
					if !ok {
						continue
					}
					sc, _ := scoresMap[mk].(map[string]any)
					contrib := 0
					if mk == meKey {
						contrib = asInt(goal["mine"])
					}
					_, _ = pool.Exec(ctx, `
						INSERT INTO study_squad_members (
							squad_id, user_id, member_key, display_name, avatar_asset, week_score, month_score, goal_contribution, sort_order
						) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
						ON CONFLICT (squad_id, user_id) DO UPDATE SET
							display_name = EXCLUDED.display_name, avatar_asset = EXCLUDED.avatar_asset,
							week_score = EXCLUDED.week_score, month_score = EXCLUDED.month_score,
							goal_contribution = EXCLUDED.goal_contribution, sort_order = EXCLUDED.sort_order`,
						squadID, uid, mk, memberNames[mk], memberAvatars[mk], asInt(sc["week"]), asInt(sc["month"]), contrib, mi+1)
				}

				_, _ = pool.Exec(ctx, `DELETE FROM study_squad_messages WHERE squad_id = $1`, squadID)
				if chat, ok := sq["chat"].([]any); ok {
					for _, cr := range chat {
						cm, _ := cr.(map[string]any)
						who := asString(cm["who"])
						var senderID *int64
						if uid, ok := memberUserIDs[who]; ok {
							senderID = &uid
						}
						rBytes, _ := json.Marshal(cm["reactions"])
						if len(rBytes) == 0 || string(rBytes) == "null" {
							rBytes = []byte(`{}`)
						}
						_, _ = pool.Exec(ctx, `
							INSERT INTO study_squad_messages (squad_id, sender_user_id, sender_key, time_label, body, image_asset, voice_seconds, reactions_json)
							VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
							squadID, senderID, who, asString(cm["time"]), asString(cm["text"]),
							extractAssetURL(cm["image"], "learner", assets), asInt(cm["voice"]), rBytes)
					}
				}

				if sess, ok := sq["sessions"].([]any); ok {
					for si, sr := range sess {
						sm, _ := sr.(map[string]any)
						_, _ = pool.Exec(ctx, `
							INSERT INTO study_squad_sessions (squad_id, ref_key, when_label, title, going_keys, attendee_count, is_live, icon_asset, sort_order)
							VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
							ON CONFLICT (squad_id, ref_key) DO UPDATE SET
								when_label = EXCLUDED.when_label, title = EXCLUDED.title, going_keys = EXCLUDED.going_keys,
								attendee_count = EXCLUDED.attendee_count, is_live = EXCLUDED.is_live, icon_asset = EXCLUDED.icon_asset`,
							squadID, asString(sm["id"]), asString(sm["when"]), asString(sm["title"]),
							asStrings(sm["going"]), asInt(sm["count"]), asBool(sm["live"]),
							extractAssetURL(sm["icon"], "learner", assets), si+1)
					}
				}

				if resList, ok := sq["resources"].([]any); ok {
					for ri, rr := range resList {
						rm, _ := rr.(map[string]any)
						_, _ = pool.Exec(ctx, `
							INSERT INTO study_squad_resources (squad_id, ref_key, title, meta, author_key, kind, sort_order)
							VALUES ($1, $2, $3, $4, $5, $6, $7)
							ON CONFLICT (squad_id, ref_key) DO UPDATE SET
								title = EXCLUDED.title, meta = EXCLUDED.meta, author_key = EXCLUDED.author_key, kind = EXCLUDED.kind`,
							squadID, asString(rm["id"]), asString(rm["title"]), asString(rm["meta"]),
							asString(rm["by"]), asString(rm["kind"]), ri+1)
					}
				}

				if tasks, ok := sq["tasks"].([]any); ok {
					for ti, tr := range tasks {
						tm, _ := tr.(map[string]any)
						_, _ = pool.Exec(ctx, `
							INSERT INTO study_squad_tasks (squad_id, ref_key, title, assignee_label, due_label, done, sort_order)
							VALUES ($1, $2, $3, $4, $5, $6, $7)
							ON CONFLICT (squad_id, ref_key) DO UPDATE SET
								title = EXCLUDED.title, assignee_label = EXCLUDED.assignee_label, due_label = EXCLUDED.due_label, done = EXCLUDED.done`,
							squadID, asString(tm["id"]), asString(tm["title"]), asString(tm["who"]),
							asString(tm["due"]), asBool(tm["done"]), ti+1)
					}
				}
				recordsSeeded++
			}
		}
	}

	// 5. Assignment Work ("Designing a school garden") & Assignment Feedback ("Forces in motion")
	aw, _ := learnerMap["assignmentWork"].(map[string]any)
	af, _ := learnerMap["assignmentFeedback"].(map[string]any)
	if aw != nil {
		extractAssetURL(aw["heroBlueprint"], "learner", assets)
		if fIcons, ok := aw["fileIcons"].(map[string]any); ok {
			for _, v := range fIcons {
				extractAssetURL(v, "learner", assets)
			}
		}
		refKey := asString(aw["id"])
		if refKey == "" {
			refKey = "a5"
		}
		viva, _ := aw["viva"].(map[string]any)
		attempts, _ := aw["attempts"].(map[string]any)
		stepsJSON, _ := json.Marshal(aw["steps"])
		if len(stepsJSON) == 0 || string(stepsJSON) == "null" {
			stepsJSON = []byte("[]")
		}
		scenarioTasksJSON, _ := json.Marshal(aw["scenarioTasks"])
		if len(scenarioTasksJSON) == 0 || string(scenarioTasksJSON) == "null" {
			scenarioTasksJSON = []byte("[]")
		}
		checklistJSON, _ := json.Marshal(aw["checklist"])
		if len(checklistJSON) == 0 || string(checklistJSON) == "null" {
			checklistJSON = []byte("[]")
		}
		filesJSON, _ := json.Marshal(aw["submitFiles"])
		if len(filesJSON) == 0 || string(filesJSON) == "null" {
			filesJSON = []byte("[]")
		}
		workStatus := asString(aw["status"])
		if workStatus == "" {
			workStatus = "draft"
		}
		weightLabel := asString(aw["weight"])
		if weightLabel == "" {
			weightLabel = asString(aw["countsToward"])
		}
		codeLang := asString(aw["codeLanguage"])
		if codeLang == "" {
			codeLang = "Python 3"
		}
		codeFile := asString(aw["codeFilename"])
		if codeFile == "" {
			codeFile = "main.py"
		}
		compTags := asStrings(aw["competencyTags"])
		if len(compTags) == 0 {
			compTags = []string{"Application", "Problem solving"}
		}

		var workBriefID int64
		if err := pool.QueryRow(ctx, `
			INSERT INTO learner_assignment_briefs (
				learner_user_id, ref_key, title, subject_name, topic_name,
				crumbs, phone_crumbs, kind, due_label, due_long, subtitle,
				scenario, competency, competency_tag, competency_tags, diagram_asset, graph_asset,
				domains, skills, instructions, questions, steps_json, scenario_tasks_json, checklist_json, files_json,
				editor_draft, final_answer, code_draft, code_language, code_filename, expected_output, expected_output_hint,
				viva_frame_asset, viva_seconds, viva_max, viva_tips,
				attempts_used, attempts_max, assessment_label, counts_toward, weight_label, status,
				receipt_code, submitted_at_label
			) VALUES (
				$1, $2, $3, $4, $5,
				$6, $7, $8, $9, $10, $11,
				$12, $13, $14, $15, $16, $17,
				$18, $19, $20, $21, $22, $23, $24, $25,
				$26, $27, $28, $29, $30, $31, $32,
				$33, $34, $35, $36,
				$37, $38, $39, $40, $41, $42,
				$43, $44
			)
			ON CONFLICT (learner_user_id, ref_key) DO UPDATE SET
				title = EXCLUDED.title,
				subject_name = EXCLUDED.subject_name,
				topic_name = EXCLUDED.topic_name,
				crumbs = EXCLUDED.crumbs,
				phone_crumbs = EXCLUDED.phone_crumbs,
				kind = EXCLUDED.kind,
				due_label = EXCLUDED.due_label,
				due_long = EXCLUDED.due_long,
				subtitle = EXCLUDED.subtitle,
				scenario = EXCLUDED.scenario,
				competency = EXCLUDED.competency,
				competency_tag = EXCLUDED.competency_tag,
				competency_tags = EXCLUDED.competency_tags,
				diagram_asset = EXCLUDED.diagram_asset,
				graph_asset = EXCLUDED.graph_asset,
				domains = EXCLUDED.domains,
				skills = EXCLUDED.skills,
				instructions = EXCLUDED.instructions,
				questions = EXCLUDED.questions,
				steps_json = EXCLUDED.steps_json,
				scenario_tasks_json = EXCLUDED.scenario_tasks_json,
				checklist_json = EXCLUDED.checklist_json,
				files_json = EXCLUDED.files_json,
				editor_draft = EXCLUDED.editor_draft,
				final_answer = EXCLUDED.final_answer,
				code_draft = EXCLUDED.code_draft,
				code_language = EXCLUDED.code_language,
				code_filename = EXCLUDED.code_filename,
				expected_output = EXCLUDED.expected_output,
				expected_output_hint = EXCLUDED.expected_output_hint,
				viva_frame_asset = EXCLUDED.viva_frame_asset,
				viva_seconds = EXCLUDED.viva_seconds,
				viva_max = EXCLUDED.viva_max,
				viva_tips = EXCLUDED.viva_tips,
				attempts_used = EXCLUDED.attempts_used,
				attempts_max = EXCLUDED.attempts_max,
				assessment_label = EXCLUDED.assessment_label,
				counts_toward = EXCLUDED.counts_toward,
				weight_label = EXCLUDED.weight_label,
				status = EXCLUDED.status,
				receipt_code = EXCLUDED.receipt_code,
				submitted_at_label = EXCLUDED.submitted_at_label,
				updated_at = now()
			RETURNING id`,
			learnerID, refKey, asString(aw["title"]), "Mathematics", "Quadratic equations",
			asStrings(aw["crumbs"]), asStrings(aw["phoneCrumbs"]),
			asString(aw["kind"]), asString(aw["due"]), asString(aw["dueLong"]), asString(aw["sub"]),
			asString(aw["scenario"]), asString(aw["competency"]), asString(aw["competencyTag"]), compTags,
			extractAssetURL(aw["diagram"], "learner", assets), extractAssetURL(aw["graph"], "learner", assets),
			asStrings(aw["domains"]), asStrings(aw["skills"]), asStrings(aw["instructions"]), asStrings(aw["questions"]),
			stepsJSON, scenarioTasksJSON, checklistJSON, filesJSON,
			asString(aw["editor"]), asString(aw["finalAnswer"]), asString(aw["code"]),
			codeLang, codeFile, asString(aw["expectedOutput"]), asString(aw["expectedOutputHint"]),
			extractAssetURL(viva["frame"], "learner", assets), asInt(viva["seconds"]), asInt(viva["max"]),
			asStrings(aw["vivaTips"]), asInt(attempts["used"]), asInt(attempts["max"]),
			asString(aw["assessment"]), asString(aw["countsToward"]), weightLabel, workStatus,
			asString(aw["receiptCode"]), asString(aw["submittedAtLabel"]),
		).Scan(&workBriefID); err != nil {
			return 0, 0, fmt.Errorf("seed assignment work brief %s: %w", refKey, err)
		}

		_, _ = pool.Exec(ctx, `DELETE FROM learner_assignment_resources WHERE brief_id = $1`, workBriefID)
		if resList, ok := aw["resources"].([]any); ok {
			for i, rr := range resList {
				rm, _ := rr.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO learner_assignment_resources (brief_id, title, meta, icon_asset, action_label, sort_order)
					VALUES ($1, $2, $3, $4, $5, $6)`,
					workBriefID, asString(rm["title"]), asString(rm["meta"]),
					extractAssetURL(rm["icon"], "learner", assets), asString(rm["action"]), i+1)
			}
		}

		_, _ = pool.Exec(ctx, `DELETE FROM learner_assignment_pages WHERE brief_id = $1 AND page_kind = 'work'`, workBriefID)
		if pages, ok := aw["pages"].([]any); ok {
			for i, pr := range pages {
				img := extractAssetURL(pr, "learner", assets)
				_, _ = pool.Exec(ctx, `
					INSERT INTO learner_assignment_pages (brief_id, page_kind, image_asset, thumb_asset, sort_order)
					VALUES ($1, 'work', $2, $2, $3)`, workBriefID, img, i+1)
			}
		}
		recordsSeeded++
	}

	if af != nil {
		fbRefKey := asString(af["id"])
		if fbRefKey == "" {
			fbRefKey = "m7"
		}
		race, _ := af["race"].(map[string]any)
		raceNotes, _ := af["raceNotes"].(map[string]any)
		teacher, _ := af["teacher"].(map[string]any)
		video, _ := af["video"].(map[string]any)
		raceMax := asInt(af["raceMaxPerCriterion"])
		if raceMax <= 0 {
			raceMax = 5
		}
		scoreObt := asInt(af["scoreObtained"])
		scoreMax := asInt(af["scoreMax"])
		if scoreMax <= 0 {
			scoreMax = raceMax * 4
		}
		teacherVerified := true
		if tv, ok := teacher["verified"].(bool); ok {
			teacherVerified = tv
		}

		var fbBriefID int64
		if err := pool.QueryRow(ctx, `
			INSERT INTO learner_assignment_briefs (
				learner_user_id, ref_key, title, subject_name, topic_name, subtitle,
				crumbs, phone_crumbs, feedback_crumbs, feedback_phone_crumbs,
				kind, feedback_kind, status, submitted_label, graded_label,
				verdict, verdict_text, cbc_level, correction_formula, revisit_skill,
				score_obtained, score_max, race_max_per_criterion,
				race_relevance, race_accuracy, race_coherence, race_excellence,
				race_note_relevance, race_note_accuracy, race_note_coherence, race_note_excellence,
				values_seen, teacher_name, teacher_role, teacher_country, teacher_verified,
				teacher_graded_label, teacher_phone_graded, teacher_photo_asset,
				teacher_voice_seconds, teacher_comment,
				video_title, video_subtitle, video_frame_asset, video_seconds, next_steps_summary,
				practice_result_json
			) VALUES (
				$1, $2, $3, $4, $5, $6,
				$7, $8, $7, $8,
				$9, $9, 'graded', $10, $11,
				$12, $13, $14, $15, $16,
				$17, $18, $19,
				$20, $21, $22, $23,
				$24, $25, $26, $27,
				$28, $29, $30, $31, $32,
				$33, $34, $35,
				$36, $37,
				$38, $39, $40, $41, $42,
				NULL
			)
			ON CONFLICT (learner_user_id, ref_key) DO UPDATE SET
				title = EXCLUDED.title,
				subject_name = EXCLUDED.subject_name,
				topic_name = EXCLUDED.topic_name,
				subtitle = EXCLUDED.subtitle,
				feedback_crumbs = EXCLUDED.feedback_crumbs,
				feedback_phone_crumbs = EXCLUDED.feedback_phone_crumbs,
				feedback_kind = EXCLUDED.feedback_kind,
				status = 'graded',
				submitted_label = EXCLUDED.submitted_label,
				graded_label = EXCLUDED.graded_label,
				verdict = EXCLUDED.verdict,
				verdict_text = EXCLUDED.verdict_text,
				cbc_level = EXCLUDED.cbc_level,
				correction_formula = EXCLUDED.correction_formula,
				revisit_skill = EXCLUDED.revisit_skill,
				score_obtained = EXCLUDED.score_obtained,
				score_max = EXCLUDED.score_max,
				race_max_per_criterion = EXCLUDED.race_max_per_criterion,
				race_relevance = EXCLUDED.race_relevance,
				race_accuracy = EXCLUDED.race_accuracy,
				race_coherence = EXCLUDED.race_coherence,
				race_excellence = EXCLUDED.race_excellence,
				race_note_relevance = EXCLUDED.race_note_relevance,
				race_note_accuracy = EXCLUDED.race_note_accuracy,
				race_note_coherence = EXCLUDED.race_note_coherence,
				race_note_excellence = EXCLUDED.race_note_excellence,
				values_seen = EXCLUDED.values_seen,
				teacher_name = EXCLUDED.teacher_name,
				teacher_role = EXCLUDED.teacher_role,
				teacher_country = EXCLUDED.teacher_country,
				teacher_verified = EXCLUDED.teacher_verified,
				teacher_graded_label = EXCLUDED.teacher_graded_label,
				teacher_phone_graded = EXCLUDED.teacher_phone_graded,
				teacher_photo_asset = EXCLUDED.teacher_photo_asset,
				teacher_voice_seconds = EXCLUDED.teacher_voice_seconds,
				teacher_comment = EXCLUDED.teacher_comment,
				video_title = EXCLUDED.video_title,
				video_subtitle = EXCLUDED.video_subtitle,
				video_frame_asset = EXCLUDED.video_frame_asset,
				video_seconds = EXCLUDED.video_seconds,
				next_steps_summary = EXCLUDED.next_steps_summary,
				practice_result_json = NULL,
				updated_at = now()
			RETURNING id`,
			learnerID, fbRefKey, asString(af["title"]), "Physics", "Forces and Motion", asString(af["sub"]),
			asStrings(af["crumbs"]), asStrings(af["phoneCrumbs"]),
			asString(af["kind"]), asString(af["submitted"]), asString(af["graded"]),
			asString(af["verdict"]), asString(af["verdictText"]), asString(af["cbcLevel"]),
			asString(af["correctionFormula"]), asString(af["revisitSkill"]),
			scoreObt, scoreMax, raceMax,
			asInt(race["relevance"]), asInt(race["accuracy"]), asInt(race["coherence"]), asInt(race["excellence"]),
			asString(raceNotes["relevance"]), asString(raceNotes["accuracy"]), asString(raceNotes["coherence"]), asString(raceNotes["excellence"]),
			asStrings(af["valuesSeen"]), asString(teacher["name"]), asString(teacher["role"]), asString(teacher["country"]), teacherVerified,
			asString(teacher["graded"]), asString(teacher["phoneGraded"]), extractAssetURL(teacher["photo"], "learner", assets),
			asInt(teacher["voiceSeconds"]), asString(teacher["comment"]),
			asString(video["title"]), asString(video["subtitle"]), extractAssetURL(video["frame"], "learner", assets), asInt(video["seconds"]),
			asString(af["nextStepsSummary"]),
		).Scan(&fbBriefID); err != nil {
			return 0, 0, fmt.Errorf("seed assignment feedback brief %s: %w", fbRefKey, err)
		}

		_, _ = pool.Exec(ctx, `DELETE FROM learner_assignment_pages WHERE brief_id = $1 AND page_kind = 'annotated'`, fbBriefID)
		if afPages, ok := af["pages"].([]any); ok {
			for i, pr := range afPages {
				pm, _ := pr.(map[string]any)
				var note *string
				if s, ok := pm["note"].(string); ok {
					note = &s
				}
				_, _ = pool.Exec(ctx, `
					INSERT INTO learner_assignment_pages (brief_id, page_kind, image_asset, thumb_asset, note, sort_order)
					VALUES ($1, 'annotated', $2, $3, $4, $5)`,
					fbBriefID, extractAssetURL(pm["image"], "learner", assets),
					extractAssetURL(pm["thumb"], "learner", assets), note, i+1)
			}
		}

		_, _ = pool.Exec(ctx, `DELETE FROM learner_assignment_feedback_items WHERE brief_id = $1`, fbBriefID)
		if chs, ok := video["chapters"].([]any); ok {
			for i, cr := range chs {
				cm, _ := cr.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO learner_assignment_feedback_items (brief_id, item_kind, at_seconds, title, sort_order)
					VALUES ($1, 'chapter', $2, $3, $4)`, fbBriefID, asInt(cm["at"]), asString(cm["title"]), i+1)
			}
		}
		if trs, ok := video["transcript"].([]any); ok {
			for i, tr := range trs {
				tm, _ := tr.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO learner_assignment_feedback_items (brief_id, item_kind, at_seconds, title, sort_order)
					VALUES ($1, 'transcript', $2, $3, $4)`, fbBriefID, asInt(tm["at"]), asString(tm["text"]), i+1)
			}
		}
		if sks, ok := af["skillsSeen"].([]any); ok {
			for i, sr := range sks {
				sm, _ := sr.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO learner_assignment_feedback_items (brief_id, item_kind, item_key, title, icon_asset, score_level, sort_order)
					VALUES ($1, 'skill', $2, $3, $4, $5, $6)`,
					fbBriefID, asString(sm["key"]), asString(sm["label"]), asString(sm["icon"]), asInt(sm["id"]), i+1)
			}
		}
		if nexts, ok := af["next"].([]any); ok {
			for i, nr := range nexts {
				nm, _ := nr.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO learner_assignment_feedback_items (brief_id, item_kind, item_key, title, subtitle, action_label, icon_asset, sort_order)
					VALUES ($1, 'next_step', $2, $3, $4, $5, $6, $7)`,
					fbBriefID, asString(nm["key"]), asString(nm["title"]), asString(nm["sub"]),
					asString(nm["action"]), extractAssetURL(nm["icon"], "learner", assets), i+1)
			}
		}
		if pracs, ok := af["practice"].([]any); ok {
			for i, pr := range pracs {
				pm, _ := pr.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO learner_assignment_feedback_items (brief_id, item_kind, title, options, answer_index, explanation, skill_group, sort_order)
					VALUES ($1, 'practice', $2, $3, $4, $5, $6, $7)`,
					fbBriefID, asString(pm["text"]), asStrings(pm["options"]), asInt(pm["answer"]),
					asString(pm["explanation"]), asString(pm["skillGroup"]), i+1)
			}
		}
		recordsSeeded++
	}

	uploaded, err := uploadDesignAssets(ctx, pool, appRoot, "learner", assets)
	if err != nil {
		return recordsSeeded, uploaded, err
	}
	return recordsSeeded, uploaded, nil
}
