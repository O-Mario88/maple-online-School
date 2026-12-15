package main

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
)

func seedTeacherSuite(ctx context.Context, pool *pgxpool.Pool, exported pagesExport, appRoot, teacherEmail string) (int, int, error) {
	tRaw, ok := exported.Pages["teacher"]
	if !ok {
		return 0, 0, fmt.Errorf("pages export has no teacher page")
	}
	var teacherMap map[string]any
	if err := json.Unmarshal(tRaw, &teacherMap); err != nil {
		return 0, 0, fmt.Errorf("parse teacher export: %w", err)
	}
	var teacherID int64
	var teacherName string
	if err := pool.QueryRow(ctx, `SELECT id, full_name FROM accounts_user WHERE email = $1`, teacherEmail).Scan(&teacherID, &teacherName); err != nil {
		return 0, 0, fmt.Errorf("find teacher %s: %w", teacherEmail, err)
	}

	assets := map[string]struct{}{}
	recordsSeeded := 0

	if home, ok := teacherMap["teacherHome"].(map[string]any); ok {
		if me, ok := home["me"].(map[string]any); ok {
			extractAssetURL(me["avatar"], "teacher", assets)
		}
	}

	// 1. Teacher Live Host Console (normalized session, materials, participants, quiz options, breakouts, chat)
	if host, ok := teacherMap["teacherHost"].(map[string]any); ok {
		slug := asString(host["sessionId"])
		if slug == "" {
			slug = "olevel-maths-quadratics"
		}
		pdf, _ := host["pdf"].(map[string]any)
		quiz, _ := host["pulseQuiz"].(map[string]any)
		comp, _ := host["comprehension"].(map[string]any)

		var sessionID int64
		if err := pool.QueryRow(ctx, `
			INSERT INTO teacher_host_sessions (
				teacher_user_id, session_slug, course_title, topic_title, elapsed_seconds,
				students_count, co_teachers_count, teacher_video_asset,
				pdf_filename, pdf_page, pdf_total_pages, pdf_heading, pdf_prompt, pdf_equation, pdf_steps,
				draw_student_ref, others_count, quiz_duration_seconds, quiz_question,
				comprehension_percent, comprehension_strong, comprehension_good, comprehension_help, comprehension_stuck,
				updated_at
			) VALUES (
				$1, $2, $3, $4, $5,
				$6, $7, $8,
				$9, $10, $11, $12, $13, $14, $15,
				$16, $17, $18, $19,
				$20, 18, 6, 4, 0,
				now()
			)
			ON CONFLICT (teacher_user_id, session_slug) DO UPDATE SET
				course_title = EXCLUDED.course_title, topic_title = EXCLUDED.topic_title,
				teacher_video_asset = EXCLUDED.teacher_video_asset, updated_at = now()
			RETURNING id`,
			teacherID, slug, asString(host["course"]), asString(host["topic"]), asInt(host["elapsedSeconds"]),
			asInt(host["studentsCount"]), asInt(host["coTeachersCount"]), extractAssetURL(host["teacherVideo"], "teacher", assets),
			asString(pdf["filename"]), asInt(pdf["page"]), asInt(pdf["totalPages"]),
			asString(pdf["heading"]), asString(pdf["prompt"]), asString(pdf["equation"]), asStrings(pdf["steps"]),
			asString(host["drawStudentId"]), asInt(host["othersCount"]),
			asInt(quiz["durationSeconds"]), asString(quiz["question"]), asInt(comp["percent"]),
		).Scan(&sessionID); err != nil {
			return 0, 0, fmt.Errorf("seed host session: %w", err)
		}

		if mats, ok := host["materials"].([]any); ok {
			for i, mr := range mats {
				m, _ := mr.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO teacher_host_materials (session_id, ref_key, title, kind, color_hex, sort_order)
					VALUES ($1, $2, $3, $4, $5, $6)
					ON CONFLICT (session_id, ref_key) DO UPDATE SET title = EXCLUDED.title, kind = EXCLUDED.kind, color_hex = EXCLUDED.color_hex`,
					sessionID, asString(m["id"]), asString(m["title"]), asString(m["kind"]), asString(m["color"]), i+1)
			}
		}
		if tiles, ok := host["studentTiles"].([]any); ok {
			for i, tr := range tiles {
				t, _ := tr.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO teacher_host_participants (session_id, ref_key, student_name, photo_asset, muted, sort_order)
					VALUES ($1, $2, $3, $4, $5, $6)
					ON CONFLICT (session_id, ref_key) DO UPDATE SET
						student_name = EXCLUDED.student_name, photo_asset = EXCLUDED.photo_asset, muted = EXCLUDED.muted`,
					sessionID, asString(t["id"]), asString(t["name"]), extractAssetURL(t["photo"], "teacher", assets), asBool(t["muted"]), i+1)
			}
		}
		if opts, ok := quiz["options"].([]any); ok {
			for i, or := range opts {
				o, _ := or.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO teacher_host_quiz_options (session_id, letter, formula, is_correct, sort_order)
					VALUES ($1, $2, $3, $4, $5)
					ON CONFLICT (session_id, letter) DO UPDATE SET formula = EXCLUDED.formula, is_correct = EXCLUDED.is_correct`,
					sessionID, asString(o["letter"]), asString(o["formula"]), asBool(o["correct"]), i+1)
			}
		}
		if rooms, ok := host["breakoutRooms"].([]any); ok {
			for i, br := range rooms {
				b, _ := br.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO teacher_host_breakouts (session_id, ref_key, room_name, students_count, sort_order)
					VALUES ($1, $2, $3, $4, $5)
					ON CONFLICT (session_id, ref_key) DO UPDATE SET room_name = EXCLUDED.room_name, students_count = EXCLUDED.students_count`,
					sessionID, asString(b["id"]), asString(b["name"]), asInt(b["students"]), i+1)
			}
		}
		_, _ = pool.Exec(ctx, `DELETE FROM teacher_host_messages WHERE session_id = $1`, sessionID)
		if chat, ok := host["chat"].([]any); ok {
			for _, cr := range chat {
				c, _ := cr.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO teacher_host_messages (session_id, sender_name, time_label, body, photo_asset)
					VALUES ($1, $2, $3, $4, $5)`,
					sessionID, asString(c["name"]), asString(c["time"]), asString(c["text"]),
					extractAssetURL(c["photo"], "teacher", assets))
			}
		}
		recordsSeeded++
	}

	// 2. Teacher AI Course Studio (normalized course, levels, lessons, competencies, resources)
	if studio, ok := teacherMap["studioNew"].(map[string]any); ok {
		if promo, ok := studio["promo"].(map[string]any); ok {
			extractAssetURL(promo["robot"], "teacher", assets)
			extractAssetURL(promo["spark"], "teacher", assets)
		}
		course, _ := studio["course"].(map[string]any)
		lesson, _ := studio["lesson"].(map[string]any)
		quiz, _ := studio["quiz"].(map[string]any)

		var courseID int64
		if err := pool.QueryRow(ctx, `
			INSERT INTO teacher_studio_courses (
				teacher_user_id, slug, title, status, description, lessons_count, board_label, subject_label,
				sample_file, cover_asset, preview_lesson_title, preview_lesson_length, preview_lesson_video_asset,
				quiz_kind, quiz_marks, quiz_question, quiz_options, quiz_answer_index, objectives, updated_at
			) VALUES (
				$1, 'o-level-mathematics', $2, $3, $4, $5, $6, $7,
				$8, $9, $10, $11, $12,
				$13, $14, $15, $16, $17, $18, now()
			)
			ON CONFLICT (teacher_user_id, slug) DO UPDATE SET
				title = EXCLUDED.title, status = EXCLUDED.status, description = EXCLUDED.description,
				cover_asset = EXCLUDED.cover_asset, preview_lesson_video_asset = EXCLUDED.preview_lesson_video_asset,
				updated_at = now()
			RETURNING id`,
			teacherID, asString(course["title"]), asString(course["status"]), asString(course["description"]),
			asInt(course["lessons"]), asString(course["board"]), asString(course["subject"]),
			asString(studio["sampleFile"]), extractAssetURL(course["cover"], "teacher", assets),
			asString(lesson["title"]), asString(lesson["length"]), extractAssetURL(lesson["video"], "teacher", assets),
			asString(quiz["kind"]), asString(quiz["marks"]), asString(quiz["question"]),
			asStrings(quiz["options"]), asInt(quiz["answer"]), asStrings(studio["objectives"]),
		).Scan(&courseID); err != nil {
			return 0, 0, fmt.Errorf("seed studio course: %w", err)
		}

		_, _ = pool.Exec(ctx, `DELETE FROM teacher_studio_levels WHERE course_id = $1`, courseID)
		if levels, ok := studio["levels"].([]any); ok {
			for li, lr := range levels {
				lm, _ := lr.(map[string]any)
				var levelID int64
				if err := pool.QueryRow(ctx, `
					INSERT INTO teacher_studio_levels (course_id, name, tag, tone, lessons_count, quizzes_count, sort_order)
					VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
					courseID, asString(lm["name"]), asString(lm["tag"]), asString(lm["tone"]),
					asInt(lm["lessons"]), asInt(lm["quizzes"]), li+1).Scan(&levelID); err == nil {
					if items, ok := lm["items"].([]any); ok {
						for ii, ir := range items {
							im, _ := ir.(map[string]any)
							_, _ = pool.Exec(ctx, `
								INSERT INTO teacher_studio_lessons (level_id, title, kind, minutes, sort_order)
								VALUES ($1, $2, $3, $4, $5)`,
								levelID, asString(im["title"]), asString(im["kind"]), asInt(im["minutes"]), ii+1)
						}
					}
				}
			}
		}
		_, _ = pool.Exec(ctx, `DELETE FROM teacher_studio_competencies WHERE course_id = $1`, courseID)
		if comps, ok := studio["competencies"].([]any); ok {
			for ci, cr := range comps {
				cm, _ := cr.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO teacher_studio_competencies (course_id, code, name, level_num, sort_order)
					VALUES ($1, $2, $3, $4, $5)`,
					courseID, asString(cm["code"]), asString(cm["name"]), asInt(cm["level"]), ci+1)
			}
		}
		_, _ = pool.Exec(ctx, `DELETE FROM teacher_studio_resources WHERE course_id = $1`, courseID)
		if resList, ok := studio["resources"].([]any); ok {
			for ri, rr := range resList {
				rm, _ := rr.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO teacher_studio_resources (course_id, title, detail, icon_name, sort_order)
					VALUES ($1, $2, $3, $4, $5)`,
					courseID, asString(rm["title"]), asString(rm["detail"]), asString(rm["icon"]), ri+1)
			}
		}
		recordsSeeded++
	}

	// 3. Teacher Shorts Creator (normalized maple_shorts rows owned by teacherID)
	if clips, ok := teacherMap["clips"].([]any); ok {
		for _, cr := range clips {
			c, _ := cr.(map[string]any)
			slug := asString(c["id"])
			if slug == "" {
				continue
			}
			if _, err := pool.Exec(ctx, `
				INSERT INTO maple_shorts (slug, teacher_user_id, teacher_name, title, subject, source_label, moment_label, status)
				VALUES ($1, $2, $3, $4, 'Mathematics · S3 Algebra and Functions', $5, $6, 'suggested')
				ON CONFLICT (slug) DO UPDATE SET
					teacher_user_id = EXCLUDED.teacher_user_id,
					title = EXCLUDED.title, source_label = EXCLUDED.source_label, moment_label = EXCLUDED.moment_label`,
				slug, teacherID, teacherName, asString(c["title"]), asString(c["source"]), asString(c["moment"])); err != nil {
				return 0, 0, fmt.Errorf("seed teacher short %s: %w", slug, err)
			}
			recordsSeeded++
		}
	}

	uploaded, err := uploadDesignAssets(ctx, pool, appRoot, "teacher", assets)
	if err != nil {
		return recordsSeeded, uploaded, err
	}
	return recordsSeeded, uploaded, nil
}
