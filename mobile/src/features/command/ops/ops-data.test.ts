import { opsDesign, playbookLine, windowOf } from './ops-data';
import { OPS_API } from './ops-sample';

describe('opsDesign', () => {
  const { ops, trails } = opsDesign(OPS_API);

  it('draws the API’s readings on the design’s charts with its axis labels', () => {
    expect(ops.hours).toEqual(OPS_API.labels);
    expect(ops.latency.p95).toHaveLength(48);
    expect(ops.latency.p95.at(-1)).toBe(85);
    expect(ops.connections.active.at(-1)).toBe(10.65);
    expect(ops.throughput.at(-1)).toBe(2668);
    expect(ops.quality.poor.at(-1)).toBe(7);
  });

  it('fills the panels from the latest figures and totals', () => {
    expect(ops.pg).toEqual({ active: 12, max: 20, pool: 42, queryMs: 1.2, lag: 0 });
    expect(ops.river).toEqual({ processed: 24810, pending: 312, failed: 7, avgMin: 1.2 });
    expect(ops.livekit).toEqual({ rooms: 1248, participants: 18320, rtt: 86, loss: 0.4 });
    expect(ops.figures).toEqual({ throughput: 2460, errorRate: 0.12, changes: { latency: -32, throughput: 18, errorRate: -64, processed: 18, pending: -45, failed: -78, avgDuration: -36 } });
    expect(ops.topQueries).toEqual([
      { q: 'SELECT classes', ms: 12 },
      { q: 'SELECT users', ms: 9 },
    ]);
  });

  it('colours the queues in the design’s order and keeps the rooms’ network figures', () => {
    expect(ops.queues.map((q) => [q.name, q.jobs])).toEqual([
      ['transcription', 8420],
      ['digest', 5210],
    ]);
    expect(ops.queues[0].color).not.toBe(ops.queues[1].color);
    expect(ops.rooms[1]).toEqual({ room: 'room_7a6e2', title: 'Physics - S5', teacher: 'Grace M.', students: 36, region: 'Africa (TZ)', rtt: 182, loss: 1.6 });
  });

  it('numbers the incidents and writes their start in Kampala time', () => {
    expect(ops.incidents[0]).toEqual({ n: 1, id: 'INC-2041', severity: 'Warning', title: 'High API latency detected', service: 'Go API', time: 'Oct 26, 14:32', status: 'Investigating' });
    expect(trails['INC-2040']).toEqual(['Investigating → Monitoring by Amina Kato, Oct 26, 15:05']);
    expect(trails['INC-2041']).toEqual([]);
  });

  it('keeps the six tiles and says what the latency is compared with', () => {
    expect(ops.stats.map((k) => k.label)).toEqual(['Platform Status', 'Go API Latency (p95)', 'PostgreSQL', 'River Job Queues', 'LiveKit (WebRTC)', 'Active Incidents']);
    expect(ops.stats[1].caption).toBe('vs. previous 24h');
    expect(opsDesign({ ...OPS_API, window: '7d' }).ops.stats[1].caption).toBe('vs. previous 7 days');
  });
});

describe('windows', () => {
  it('maps the design’s window names onto the API’s', () => {
    expect(windowOf('Last 24 hours')).toBe('24h');
    expect(windowOf('Last 7 days')).toBe('7d');
    expect(windowOf('Last hour')).toBe('1h');
  });

  it('writes the playbook as the design says it', () => {
    expect(playbookLine(OPS_API.playbook)).toBe('Playbook: who to page, how to fail over LiveKit, how to drain River queues.');
  });
});
