// STEP 0 PLACEHOLDER — types only, no data loading, no predictions.
// The Fixture / League / ClubRow shapes are copied verbatim from the base
// lib/fixtures.ts so the 12 reused components type-check unchanged.
// Step 1 replaces this file with the frozen-contract data layer (r2 §5 Step 1):
// Fixture becomes a jingcai fixture (体彩编号、联赛、球队、开球时间、开售状态、
// 体彩赔率、让球线、截止时间) read from frozen JSON, never from base data files.
// This file must never read base data/ files, ClubElo, API-Football or RSS.
export interface League {
  name: string;
  slug: string;
}

export interface ClubRow {
  elo: number;
  club: string;
  slug: string;
  logo?: string | null;
}

export interface Fixture {
  id: number;
  slug: string;
  date: string; // ISO kickoff
  round: string;
  venue: string | null;
  city: string | null;
  league: League;
  home: ClubRow;
  away: ClubRow;
}
