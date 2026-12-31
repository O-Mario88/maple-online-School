package httpx

import (
	"sync"
	"time"
)

// Tries counts what may go wrong only so often in a window, such as passwords typed wrongly. A try is taken before it
// is made, so many at once can't slip past together, and given back when it comes out right.
// It is in-memory, so each API instance counts separately.
type Tries struct {
	limit   int
	window  time.Duration
	now     func() time.Time
	mu      sync.Mutex
	buckets map[string]*bucket
}

// NewTries allows limit tries per key in each window.
func NewTries(limit int, window time.Duration) *Tries {
	return &Tries{limit: limit, window: window, now: time.Now, buckets: map[string]*bucket{}}
}

// Take uses one of key's tries, or reports that none are left.
func (t *Tries) Take(key string) bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	now := t.now()
	b, ok := t.buckets[key]
	if !ok || now.After(b.resetAt) {
		b = &bucket{resetAt: now.Add(t.window)}
		t.buckets[key] = b
	}
	if b.count >= t.limit {
		return false
	}
	b.count++
	if len(t.buckets) > maxTrackedClients {
		prune(t.buckets, now)
	}
	return true
}

// GiveBack returns a try taken for key. Once its window is over there is nothing to return.
func (t *Tries) GiveBack(key string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if b, ok := t.buckets[key]; ok && b.count > 0 && !t.now().After(b.resetAt) {
		b.count--
	}
}
