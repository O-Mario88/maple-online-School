package main

import (
	"testing"
	"time"
)

const opsSampleJSON = `{"ops": {
	"stats": [{"label": "Go API Latency (p95)", "value": "98 ms", "delta": "32%", "down": true}, {"label": "River Job Queues", "value": "24,810", "delta": "18%"}],
	"hours": ["00:00", "04:00", "08:00", "12:00", "16:00", "20:00", ""],
	"latency": {"p50": [50, 52], "p95": [94, 85], "p99": [190, 185]},
	"throughput": [1759, 1840],
	"errorRate": [0.63, 0.48],
	"pg": {"active": 12, "max": 20, "pool": 42, "queryMs": 1.2, "lag": 0},
	"connections": {"active": [10.65, 12.3], "idle": [6, 7], "waiting": [1.2, 1.5]},
	"topQueries": [{"q": "SELECT classes", "ms": 12}],
	"river": {"processed": 24810, "pending": 312, "failed": 7, "avgMin": 1.2},
	"queues": [{"name": "transcription", "jobs": 8420, "color": "#2D4A6E"}, {"name": "digest", "jobs": 5210, "color": "#15803D"}],
	"livekit": {"rooms": 1248, "participants": 18320, "rtt": 86, "loss": 0.4},
	"quality": {"good": [74, 78], "fair": [17, 15], "poor": [9, 7]},
	"incidents": [
		{"n": 1, "id": "INC-2041", "severity": "Warning", "title": "High API latency detected", "service": "Go API", "time": "Oct 26, 14:32", "status": "Investigating"},
		{"n": 6, "id": "INC-2036", "severity": "Info", "title": "Scheduled maintenance completed", "service": "Infrastructure", "time": "Oct 26, 01:00", "status": "Resolved"}
	],
	"rooms": [{"room": "room_8f2a1", "title": "Mathematics - P5", "teacher": "Agnes N.", "students": 28, "region": "Africa (UG)", "rtt": 72, "loss": 0.3}],
	"windows": ["Last 24 hours", "Last 7 days", "Last hour"],
	"figures": {"throughput": 2460, "errorRate": 0.12, "changes": {"latency": -32, "throughput": 18, "errorRate": -64, "processed": 18, "pending": -45, "failed": -78, "avgDuration": -36}},
	"playbook": ["Who to page", "How to fail over LiveKit", "How to drain River queues"]
}}`

func TestTheSampleOperationsAreReadAsReadingsOnTheSampleDay(t *testing.T) {
	s, err := opsFromExport(commandPagesWith(opsSampleJSON))
	if err != nil {
		t.Fatal(err)
	}
	day := time.Date(2026, 10, 26, 0, 0, 0, 0, eat)
	at := map[string]map[time.Time]float64{}
	for _, x := range s.Samples {
		if at[x.Metric] == nil {
			at[x.Metric] = map[time.Time]float64{}
		}
		at[x.Metric][x.At] = x.Value
	}
	if at["latency_p95"][day.Add(30*time.Minute)] != 85 || at["conn_active"][day] != 10.65 {
		t.Errorf("half-hourly readings: %v %v", at["latency_p95"], at["conn_active"])
	}
	if at["throughput"][day.Add(time.Hour)] != 1840 || at["quality_poor"][day.Add(time.Hour)] != 7 || at["error_rate"][day] != 0.63 {
		t.Errorf("hourly readings: %v %v %v", at["throughput"], at["quality_poor"], at["error_rate"])
	}
	if len(s.Samples) != 3*2+3*2+2+2+3*2 {
		t.Errorf("%d readings", len(s.Samples))
	}
	want := map[string]float64{"pg_active": 12, "pg_max": 20, "pg_pool": 42, "pg_query_ms": 1.2, "pg_lag": 0, "jobs_pending": 312, "jobs_failed": 7,
		"jobs_avg_min": 1.2, "rtt_ms": 86, "loss": 0.4, "throughput": 2460, "error_rate": 0.12}
	for m, v := range want {
		if s.Readings[m] != v {
			t.Errorf("%s = %v, want %v", m, s.Readings[m], v)
		}
	}
	if inc := s.Incidents[0]; inc.Ref != "INC-2041" || inc.Position != 1 || !inc.StartedAt.Equal(day.Add(14*time.Hour+32*time.Minute)) {
		t.Errorf("incident: %+v", inc)
	}
	if len(s.Playbook) != 3 || s.Queues[1].Name != "digest" || s.Rooms[0].RttMs != 72 || s.Queries[0].AvgMs != 12 {
		t.Errorf("lists: %+v %+v %+v %+v", s.Playbook, s.Queues, s.Rooms, s.Queries)
	}
}

func TestOperationsBringForwardWhatTheRecordsDontCount(t *testing.T) {
	s, err := opsFromExport(commandPagesWith(opsSampleJSON))
	if err != nil {
		t.Fatal(err)
	}
	f := opsForward(s)
	want := map[string]int64{
		"processed": 24810 - 8420 - 5210, "rooms": 1248 - 1, "participants": 18320 - 28,
		"change:latency": -32, "change:throughput": 18, "change:error_rate": -64, "change:processed": 18,
		"change:pending": -45, "change:failed": -78, "change:avg_duration": -36,
	}
	for m, v := range want {
		if f[m] != v {
			t.Errorf("%s = %d, want %d", m, f[m], v)
		}
	}
	if len(f) != len(want) {
		t.Errorf("brought forward %v", f)
	}
}

func TestOperationsRefuseASampleWithoutItsFigures(t *testing.T) {
	if _, err := opsFromExport(commandPagesWith(`{"ops": {"incidents": []}}`)); err == nil {
		t.Error("a sample without its figures was read")
	}
}
