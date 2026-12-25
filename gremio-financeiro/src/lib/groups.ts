import { ALLOWED_MILITARY_RANKS, type AllowedMilitaryRank } from '../types';

export type GroupId = 'cabos_soldados' | 'sargentos';

export interface GroupConfig {
  id: GroupId;
  name: string;
  shortName: string;
  description: string;
  unitName: string;
  unitShortName: string;
  allowedRanks: readonly AllowedMilitaryRank[];
}

export const GROUPS: Record<GroupId, GroupConfig> = {
  cabos_soldados: {
    id: 'cabos_soldados',
    name: 'Cabos e Soldados',
    shortName: 'Cabos e Soldados',
    description: 'Grêmio dos Cabos e Soldados',
    unitName: '1ª Companhia de Fuzileiros - Treme Terra',
    unitShortName: '1ª CFz - Treme Terra',
    allowedRanks: ['SD_RC', 'SD_ENG', 'CB'],
  },
  sargentos: {
    id: 'sargentos',
    name: 'Sargentos',
    shortName: 'Sargentos',
    description: 'Grêmio dos Sargentos',
    unitName: 'Grêmio dos Sargentos - Treme Terra',
    unitShortName: 'Sargentos - Treme Terra',
    allowedRanks: ['SG', 'ALUNO_CFST'],
  },
};

export function getAllowedRanks(groupId: GroupId): readonly AllowedMilitaryRank[] {
  return GROUPS[groupId].allowedRanks;
}

export function getRankOptions(groupId: GroupId): { value: AllowedMilitaryRank; label: string }[] {
  return ALLOWED_MILITARY_RANKS
    .filter(item => GROUPS[groupId].allowedRanks.includes(item.value))
    .map(({ value, label }) => ({ value, label }));
}

export function resolveGroupId(value: string | undefined | null, fallback: GroupId = 'cabos_soldados'): GroupId {
  return isGroupId(value) ? value : fallback;
}

export const GROUP_LIST = Object.values(GROUPS);

export function isGroupId(value: string | undefined | null): value is GroupId {
  return value === 'cabos_soldados' || value === 'sargentos';
}

export function getGroup(groupId: GroupId): GroupConfig {
  return GROUPS[groupId];
}

export function groupBasePath(groupId: GroupId): string {
  return `/g/${groupId}`;
}

export function panelPath(groupId: GroupId): string {
  return `/painel/${groupId}`;
}

const LAST_GROUP_KEY = 'treme-terra:last-group';

export function getLastGroupId(): GroupId | null {
  try {
    const value = window.localStorage.getItem(LAST_GROUP_KEY);
    return isGroupId(value) ? value : null;
  } catch {
    return null;
  }
}

export function setLastGroupId(groupId: GroupId): void {
  try {
    window.localStorage.setItem(LAST_GROUP_KEY, groupId);
  } catch {
    // ignore
  }
}
