/** The sample's activity day by day, as the Go API counts it from the people the seeder stores. The days are the reference's. */
import type { components } from '@/lib/api/schema';

type Schemas = components['schemas'];

export const trend: Schemas['CommandEngagement']['trend'] = [
  { day: '2025-01-02', daily: 23_746, weekly: 52_742, monthly: 78_042 },
  { day: '2025-01-03', daily: 22_541, weekly: 53_059, monthly: 78_015 },
  { day: '2025-01-04', daily: 23_229, weekly: 53_427, monthly: 78_090 },
  { day: '2025-01-05', daily: 23_401, weekly: 53_043, monthly: 78_152 },
  { day: '2025-01-06', daily: 24_090, weekly: 55_289, monthly: 78_241 },
  { day: '2025-01-07', daily: 24_950, weekly: 55_663, monthly: 78_322 },
  { day: '2025-01-08', daily: 25_294, weekly: 51_485, monthly: 78_401 },
  { day: '2025-01-09', daily: 24_520, weekly: 51_484, monthly: 78_476 },
  { day: '2025-01-10', daily: 21_342, weekly: 51_578, monthly: 78_551 },
  { day: '2025-01-11', daily: 22_996, weekly: 51_564, monthly: 78_618 },
  { day: '2025-01-12', daily: 23_166, weekly: 49_106, monthly: 78_683 },
  { day: '2025-01-13', daily: 23_847, weekly: 49_452, monthly: 78_759 },
  { day: '2025-01-14', daily: 24_699, weekly: 50_424, monthly: 78_825 },
  { day: '2025-01-15', daily: 25_040, weekly: 50_880, monthly: 78_906 },
  { day: '2025-01-16', daily: 24_273, weekly: 52_286, monthly: 78_979 },
  { day: '2025-01-17', daily: 21_125, weekly: 52_548, monthly: 79_038 },
  { day: '2025-01-18', daily: 25_886, weekly: 57_138, monthly: 79_106 },
  { day: '2025-01-19', daily: 26_078, weekly: 55_853, monthly: 79_157 },
  { day: '2025-01-20', daily: 26_845, weekly: 54_885, monthly: 79_241 },
  { day: '2025-01-21', daily: 27_804, weekly: 54_481, monthly: 79_311 },
  { day: '2025-01-22', daily: 28_188, weekly: 54_010, monthly: 79_372 },
  { day: '2025-01-23', daily: 27_325, weekly: 53_766, monthly: 79_453 },
  { day: '2025-01-24', daily: 23_781, weekly: 50_804, monthly: 79_515 },
  { day: '2025-01-25', daily: 26_996, weekly: 52_683, monthly: 79_582 },
  { day: '2025-01-26', daily: 27_196, weekly: 51_820, monthly: 79_650 },
  { day: '2025-01-27', daily: 27_996, weekly: 50_985, monthly: 79_720 },
  { day: '2025-01-28', daily: 28_996, weekly: 51_151, monthly: 79_792 },
  { day: '2025-01-29', daily: 29_396, weekly: 51_964, monthly: 79_870 },
  { day: '2025-01-30', daily: 28_500, weekly: 53_244, monthly: 79_937 },
  { day: '2025-01-31', daily: 24_800, weekly: 52_400, monthly: 80_000 },
];

export const productDays: Record<Schemas['CommandEngagement']['products'][number]['key'], number[]> = {
  reading: [7_808, 7_617, 7_735, 7_818, 8_082, 8_214, 8_317, 8_296, 7_234, 7_781, 7_824, 7_953, 8_444, 8_197, 8_406, 7_160, 7_237, 8_887, 8_272, 8_930, 9_383, 8_649, 8_692, 7_810, 9_387, 8_705, 9_749, 9_950, 9_108, 9_475],
  video: [6_043, 5_864, 5_851, 5_865, 6_170, 6_311, 6_432, 6_196, 5_507, 5_746, 6_028, 6_240, 6_281, 6_493, 6_182, 5_536, 6_164, 6_299, 6_617, 6_806, 6_784, 6_714, 6_005, 6_565, 6_588, 7_023, 7_315, 7_191, 7_195, 6_369],
  live: [1_888, 1_894, 1_882, 1_893, 1_849, 1_995, 2_010, 2_027, 1_782, 1_968, 1_915, 1_940, 1_966, 1_969, 2_007, 1_788, 1_834, 2_072, 1_986, 2_156, 2_141, 2_023, 2_101, 1_920, 2_290, 2_140, 2_372, 2_364, 2_225, 2_293],
  practice: [7_617, 7_264, 7_335, 7_592, 7_619, 8_095, 8_010, 7_856, 6_903, 7_418, 7_554, 7_659, 8_068, 8_039, 7_814, 6_956, 7_868, 8_334, 8_388, 8_841, 8_943, 8_577, 7_911, 8_307, 8_852, 8_907, 9_290, 9_361, 9_164, 8_298],
  squads: [1_644, 1_529, 1_620, 1_593, 1_660, 1_718, 1_764, 1_667, 1_446, 1_579, 1_641, 1_691, 1_752, 1_748, 1_632, 1_471, 1_780, 1_751, 1_847, 1_930, 1_976, 1_930, 1_784, 1_812, 1_872, 1_992, 2_089, 2_143, 2_047, 1_812],
};
