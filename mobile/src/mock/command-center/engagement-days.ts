/** The sample's activity day by day, as the Go API counts it from the people the seeder stores. The days are the reference's. */
import type { components } from '@/lib/api/schema';

type Schemas = components['schemas'];

export const trend: Schemas['CommandEngagement']['trend'] = [
  { day: '2025-01-02', daily: 23_939, weekly: 53_276, monthly: 78_524 },
  { day: '2025-01-03', daily: 22_745, weekly: 53_076, monthly: 78_507 },
  { day: '2025-01-04', daily: 23_438, weekly: 53_861, monthly: 78_556 },
  { day: '2025-01-05', daily: 23_593, weekly: 53_454, monthly: 78_616 },
  { day: '2025-01-06', daily: 24_324, weekly: 53_586, monthly: 78_728 },
  { day: '2025-01-07', daily: 25_155, weekly: 56_145, monthly: 78_891 },
  { day: '2025-01-08', daily: 25_502, weekly: 51_700, monthly: 78_962 },
  { day: '2025-01-09', daily: 24_763, weekly: 51_819, monthly: 79_022 },
  { day: '2025-01-10', daily: 21_517, weekly: 51_889, monthly: 79_106 },
  { day: '2025-01-11', daily: 23_110, weekly: 51_907, monthly: 79_171 },
  { day: '2025-01-12', daily: 23_287, weekly: 51_693, monthly: 79_224 },
  { day: '2025-01-13', daily: 23_966, weekly: 49_713, monthly: 79_289 },
  { day: '2025-01-14', daily: 24_822, weekly: 50_726, monthly: 79_344 },
  { day: '2025-01-15', daily: 25_165, weekly: 51_688, monthly: 79_419 },
  { day: '2025-01-16', daily: 24_395, weekly: 52_452, monthly: 79_469 },
  { day: '2025-01-17', daily: 21_244, weekly: 52_772, monthly: 79_520 },
  { day: '2025-01-18', daily: 25_871, weekly: 57_334, monthly: 79_579 },
  { day: '2025-01-19', daily: 26_063, weekly: 56_137, monthly: 79_616 },
  { day: '2025-01-20', daily: 26_829, weekly: 55_367, monthly: 79_672 },
  { day: '2025-01-21', daily: 27_787, weekly: 54_758, monthly: 79_728 },
  { day: '2025-01-22', daily: 28_171, weekly: 54_333, monthly: 79_768 },
  { day: '2025-01-23', daily: 27_308, weekly: 53_917, monthly: 79_806 },
  { day: '2025-01-24', daily: 23_766, weekly: 50_787, monthly: 79_859 },
  { day: '2025-01-25', daily: 26_996, weekly: 52_713, monthly: 79_907 },
  { day: '2025-01-26', daily: 27_196, weekly: 51_781, monthly: 79_961 },
  { day: '2025-01-27', daily: 27_996, weekly: 51_072, monthly: 79_981 },
  { day: '2025-01-28', daily: 28_996, weekly: 51_212, monthly: 79_990 },
  { day: '2025-01-29', daily: 29_396, weekly: 51_908, monthly: 79_997 },
  { day: '2025-01-30', daily: 28_500, weekly: 53_217, monthly: 80_028 },
  { day: '2025-01-31', daily: 24_800, weekly: 52_400, monthly: 80_000 },
];

export const productDays: Record<Schemas['CommandEngagement']['products'][number]['key'], number[]> = {
  reading: [7_751, 7_772, 7_705, 7_861, 8_004, 8_410, 8_461, 8_333, 7_094, 7_705, 7_983, 7_981, 8_441, 8_398, 8_280, 7_326, 7_127, 8_836, 8_198, 8_994, 9_193, 8_667, 8_745, 7_715, 9_290, 8_707, 9_683, 10_009, 9_105, 9_346],
  video: [6_033, 5_712, 6_068, 5_935, 6_087, 6_353, 6_367, 6_248, 5_506, 5_965, 5_869, 6_270, 6_202, 6_379, 6_262, 5_485, 6_237, 6_257, 6_740, 6_757, 6_778, 6_749, 6_051, 6_455, 6_607, 6_982, 7_263, 7_224, 7_079, 6_460],
  live: [1_842, 1_921, 1_869, 1_926, 1_898, 2_061, 1_969, 2_074, 1_811, 1_795, 1_995, 1_936, 2_047, 1_952, 2_007, 1_860, 1_783, 2_034, 2_041, 2_139, 2_090, 2_164, 2_047, 1_907, 2_199, 2_182, 2_389, 2_269, 2_282, 2_201],
  practice: [7_642, 7_328, 7_424, 7_627, 7_715, 8_016, 8_093, 7_981, 6_804, 7_525, 7_470, 7_775, 7_963, 8_005, 7_967, 6_866, 7_987, 8_162, 8_396, 8_772, 8_835, 8_684, 7_793, 8_351, 8_667, 8_941, 9_239, 9_398, 9_098, 8_316],
  squads: [1_636, 1_593, 1_565, 1_565, 1_658, 1_708, 1_751, 1_640, 1_503, 1_603, 1_689, 1_656, 1_705, 1_694, 1_725, 1_491, 1_698, 1_842, 1_860, 1_938, 1_946, 1_911, 1_775, 1_747, 1_907, 2_011, 2_091, 2_080, 2_069, 1_863],
};
