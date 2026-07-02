// ─── Thesis & Theme History ───────────────────────────────────────────────────
// 6 quarters of simulated evidence / consensus-shift trajectories.
// Final quarter values are tuned to agree (±0.02) with computeMetrics evidenceScore.
//
// evidenceScore final values from seeded signals (validated / total per thesis):
//   TH_AI:        2 validated / 2 total = 1.00
//   TH_ENERGY:    0 validated / 2 total = 0.00
//   TH_COMMODITY: 2 validated / 2 total = 1.00
//   TH_GEO:       2 validated / 2 total = 1.00
//   TH_CHINA:     0 validated / 1 total = 0.00

export interface QuarterPoint {
  fy: number
  fq: number
  value: number
}

// thesisEvidenceHistory: thesisId → 6 quarters, value = evidence 0–1
// Trajectories are hand-authored to be plausible multi-quarter stories.
export const thesisEvidenceHistory: Record<string, QuarterPoint[]> = {
  TH_AI: [
    { fy: 2025, fq: 1, value: 0.40 },
    { fy: 2025, fq: 2, value: 0.55 },
    { fy: 2025, fq: 3, value: 0.68 },
    { fy: 2025, fq: 4, value: 0.78 },
    { fy: 2026, fq: 1, value: 0.88 },
    { fy: 2026, fq: 2, value: 1.00 }, // final = 1.00 ✓
  ],
  TH_ENERGY: [
    { fy: 2025, fq: 1, value: 0.80 },
    { fy: 2025, fq: 2, value: 0.75 },
    { fy: 2025, fq: 3, value: 0.65 },
    { fy: 2025, fq: 4, value: 0.50 },
    { fy: 2026, fq: 1, value: 0.30 },
    { fy: 2026, fq: 2, value: 0.00 }, // final = 0.00 ✓ (challenged both signals)
  ],
  TH_COMMODITY: [
    { fy: 2025, fq: 1, value: 0.35 },
    { fy: 2025, fq: 2, value: 0.48 },
    { fy: 2025, fq: 3, value: 0.60 },
    { fy: 2025, fq: 4, value: 0.72 },
    { fy: 2026, fq: 1, value: 0.85 },
    { fy: 2026, fq: 2, value: 1.00 }, // final = 1.00 ✓
  ],
  TH_GEO: [
    { fy: 2025, fq: 1, value: 0.50 },
    { fy: 2025, fq: 2, value: 0.60 },
    { fy: 2025, fq: 3, value: 0.68 },
    { fy: 2025, fq: 4, value: 0.78 },
    { fy: 2026, fq: 1, value: 0.90 },
    { fy: 2026, fq: 2, value: 1.00 }, // final = 1.00 ✓
  ],
  TH_CHINA: [
    { fy: 2025, fq: 1, value: 0.55 },
    { fy: 2025, fq: 2, value: 0.45 },
    { fy: 2025, fq: 3, value: 0.35 },
    { fy: 2025, fq: 4, value: 0.25 },
    { fy: 2026, fq: 1, value: 0.12 },
    { fy: 2026, fq: 2, value: 0.00 }, // final = 0.00 ✓ (all signals challenged)
  ],
}

// themeConsensusHistory: themeId → 6 quarters, value = consensusShift (signed)
// Values are plausible trend lines; final value = current theme.consensusShift (from seed.ts).
export const themeConsensusHistory: Record<string, QuarterPoint[]> = {
  // AI cluster
  C_AI: [
    { fy: 2025, fq: 1, value: +3  },
    { fy: 2025, fq: 2, value: +5  },
    { fy: 2025, fq: 3, value: +6  },
    { fy: 2025, fq: 4, value: +7  },
    { fy: 2026, fq: 1, value: +8  },
    { fy: 2026, fq: 2, value: +8  }, // current = +8
  ],
  T_DATACENTER: [
    { fy: 2025, fq: 1, value: +5  },
    { fy: 2025, fq: 2, value: +7  },
    { fy: 2025, fq: 3, value: +9  },
    { fy: 2025, fq: 4, value: +10 },
    { fy: 2026, fq: 1, value: +11 },
    { fy: 2026, fq: 2, value: +11 }, // current = +11
  ],
  T_AIPOWER: [
    { fy: 2025, fq: 1, value: +2  },
    { fy: 2025, fq: 2, value: +5  },
    { fy: 2025, fq: 3, value: +8  },
    { fy: 2025, fq: 4, value: +11 },
    { fy: 2026, fq: 1, value: +13 },
    { fy: 2026, fq: 2, value: +14 }, // current = +14
  ],
  T_NUCLEAR: [
    { fy: 2025, fq: 1, value: +4  },
    { fy: 2025, fq: 2, value: +7  },
    { fy: 2025, fq: 3, value: +10 },
    { fy: 2025, fq: 4, value: +13 },
    { fy: 2026, fq: 1, value: +15 },
    { fy: 2026, fq: 2, value: +16 }, // current = +16
  ],
  T_SEMICONDUCTOR: [
    { fy: 2025, fq: 1, value: +2  },
    { fy: 2025, fq: 2, value: +4  },
    { fy: 2025, fq: 3, value: +5  },
    { fy: 2025, fq: 4, value: +6  },
    { fy: 2026, fq: 1, value: +6  },
    { fy: 2026, fq: 2, value: +6  }, // current = +6
  ],
  T_HORMUZ: [
    { fy: 2025, fq: 1, value: +5  },
    { fy: 2025, fq: 2, value: +3  },
    { fy: 2025, fq: 3, value: +1  },
    { fy: 2025, fq: 4, value: 0   },
    { fy: 2026, fq: 1, value: -1  },
    { fy: 2026, fq: 2, value: -2  }, // current = -2
  ],
  T_RATES: [
    { fy: 2025, fq: 1, value: +3  },
    { fy: 2025, fq: 2, value: +1  },
    { fy: 2025, fq: 3, value: 0   },
    { fy: 2025, fq: 4, value: -2  },
    { fy: 2026, fq: 1, value: -4  },
    { fy: 2026, fq: 2, value: -5  }, // current = -5
  ],
  T_COPPER: [
    { fy: 2025, fq: 1, value: +2  },
    { fy: 2025, fq: 2, value: +4  },
    { fy: 2025, fq: 3, value: +5  },
    { fy: 2025, fq: 4, value: +7  },
    { fy: 2026, fq: 1, value: +7  },
    { fy: 2026, fq: 2, value: +8  }, // current = +8
  ],
  T_CHINACONSUMER: [
    { fy: 2025, fq: 1, value: -1  },
    { fy: 2025, fq: 2, value: -3  },
    { fy: 2025, fq: 3, value: -4  },
    { fy: 2025, fq: 4, value: -5  },
    { fy: 2026, fq: 1, value: -5  },
    { fy: 2026, fq: 2, value: -6  }, // current = -6
  ],
  C_GEO: [
    { fy: 2025, fq: 1, value: +1  },
    { fy: 2025, fq: 2, value: +2  },
    { fy: 2025, fq: 3, value: +2  },
    { fy: 2025, fq: 4, value: +3  },
    { fy: 2026, fq: 1, value: +3  },
    { fy: 2026, fq: 2, value: +3  }, // current = +3
  ],
}
