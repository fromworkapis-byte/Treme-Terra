// ===== IMPORTAÇÃO DE LISTA DE INTEGRANTES =====
import type { AllowedMilitaryRank, MilitaryRank } from '../types';
import type { GroupId } from './groups';

export interface ParsedMember {
  rank: MilitaryRank;
  name: string;
  phone: string;
}

const RANK_GROUPS: Record<GroupId, { pattern: RegExp; rank: AllowedMilitaryRank; label: string }[]> = {
  cabos_soldados: [
    { pattern: /^\s*cabos?\s*:?\s*-?\s*$/i, rank: 'CB', label: 'Cabos' },
    { pattern: /^\s*soldados?\s*:?\s*-?\s*$/i, rank: 'SD_ENG', label: 'Soldados' },
  ],
  sargentos: [
    { pattern: /^\s*sargentos?\s*:?\s*-?\s*$/i, rank: 'SG', label: 'Sargentos' },
    { pattern: /^\s*alun[oa]s?\s*(?:do\s*)?cfst\s*:?\s*-?\s*$/i, rank: 'ALUNO_CFST', label: 'Alunos CFST' },
  ],
};

/** Chave estável para evitar cadastro duplicado do mesmo posto + nome. */
export function memberIdentityKey(rank: string, name: string): string {
  return `${rank.trim().toLowerCase()}|${name.trim().replace(/\s+/g, ' ').toLowerCase()}`;
}

function maskPhone(digits: string): string {
  return digits.length === 11
    ? `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
    : `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
}

/** Interpreta uma lista com cabeçalhos de grupo e linhas "N. Nome - telefone". */
export function parseMemberList(text: string, groupId: GroupId): { members: ParsedMember[]; errors: string[] } {
  const groups = RANK_GROUPS[groupId];
  const members: ParsedMember[] = [];
  const errors: string[] = [];
  let currentRank: MilitaryRank | null = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const group = groups.find(candidate => candidate.pattern.test(line));
    if (group) {
      currentRank = group.rank;
      continue;
    }

    if (!currentRank) {
      errors.push(`"${line}": informe o grupo (${groups.map(item => item.label).join(' ou ')}) antes dos nomes.`);
      continue;
    }

    const phoneMatch = line.match(/\+?\d[\d\s().-]{8,16}\d/);
    if (!phoneMatch) {
      errors.push(`"${line}": telefone não encontrado.`);
      continue;
    }

    const rawDigits = phoneMatch[0].replace(/\D/g, '');
    const digits = rawDigits.length > 11 && rawDigits.startsWith('55') ? rawDigits.slice(2) : rawDigits;
    if (digits.length !== 10 && digits.length !== 11) {
      errors.push(`"${line}": telefone com ${digits.length} dígitos (esperado 10 ou 11).`);
      continue;
    }

    const name = line.slice(0, phoneMatch.index)
      .replace(/^\s*\d+\s*[.)-]?\s*/, '')
      .replace(/\s*[-–—:]\s*$/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (name.length < 2) {
      errors.push(`"${line}": nome inválido.`);
      continue;
    }

    members.push({ rank: currentRank, name, phone: maskPhone(digits) });
  }

  return { members, errors };
}
