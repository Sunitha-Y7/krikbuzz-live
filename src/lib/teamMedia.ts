import type { TeamInfo } from '../shared/types.ts';
import indiaPortrait from '../assets/images/india_captain_portrait_1798383003844.jpg';
import australiaPortrait from '../assets/images/australia_captain_portrait_1798383004823.jpg';
import indiaCrest from '../assets/images/india_team_crest_1798383003892.jpg';
import australiaCrest from '../assets/images/australia_team_crest_1798383005190.jpg';
import miPortrait from '../assets/images/mi_player_portrait_1798383005329.jpg';
import stadiumNightBackdrop from '../assets/images/stadium_hero_night_1797954658854.jpg';

export const STADIUM_NIGHT_BACKDROP = stadiumNightBackdrop;

export interface TeamBroadcastMeta {
  captain: string;
  featuredPlayer: string;
  featuredRole: string;
  jerseyNumber: string;
  portraitSrc?: string;
  crestSrc?: string;
}

const TEAM_META_MAP: Record<string, TeamBroadcastMeta> = {
  IND: {
    captain: 'Rohit Sharma',
    featuredPlayer: 'Virat Kohli',
    featuredRole: 'Top-Order Batter',
    jerseyNumber: '18',
    portraitSrc: indiaPortrait,
    crestSrc: indiaCrest,
  },
  AUS: {
    captain: 'Pat Cummins',
    featuredPlayer: 'Pat Cummins',
    featuredRole: 'Captain · Fast Bowler',
    jerseyNumber: '30',
    portraitSrc: australiaPortrait,
    crestSrc: australiaCrest,
  },
  MI: {
    captain: 'Hardik Pandya',
    featuredPlayer: 'Jasprit Bumrah',
    featuredRole: 'Pace Spearhead',
    jerseyNumber: '93',
    portraitSrc: miPortrait,
  },
  CSK: {
    captain: 'Ruturaj Gaikwad',
    featuredPlayer: 'MS Dhoni',
    featuredRole: 'Keeper · Finisher',
    jerseyNumber: '07',
  },
  RCB: {
    captain: 'Faf du Plessis',
    featuredPlayer: 'Virat Kohli',
    featuredRole: 'Star Batter',
    jerseyNumber: '18',
  },
  KKR: {
    captain: 'Shreyas Iyer',
    featuredPlayer: 'Sunil Narine',
    featuredRole: 'All-Rounder',
    jerseyNumber: '74',
  },
  SRH: {
    captain: 'Pat Cummins',
    featuredPlayer: 'Pat Cummins',
    featuredRole: 'Captain · Fast Bowler',
    jerseyNumber: '30',
  },
  ENG: {
    captain: 'Jos Buttler',
    featuredPlayer: 'Jos Buttler',
    featuredRole: 'Captain · Keeper',
    jerseyNumber: '63',
  },
  SA: {
    captain: 'Temba Bavuma',
    featuredPlayer: 'Kagiso Rabada',
    featuredRole: 'Fast Bowler',
    jerseyNumber: '25',
  },
};

export function getTeamBroadcastMeta(team: TeamInfo): TeamBroadcastMeta {
  const key = team.shortName.toUpperCase();
  if (TEAM_META_MAP[key]) return TEAM_META_MAP[key];
  return {
    captain: team.players[0] ?? '',
    featuredPlayer: team.players[0] ?? team.name,
    featuredRole: '',
    jerseyNumber: '',
  };
}

