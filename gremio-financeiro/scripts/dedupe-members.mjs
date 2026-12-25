// Correção única do efetivo duplicado (cópias sem pagamento nem comprovante).
// Mantém integralmente o documento que possui pagamentos/comprovantes (mesmo ID),
// e apaga somente as cópias sem nenhum pagamento ou anexo vinculado.
// Uso:
//   node scripts/dedupe-members.mjs                 # dry-run (padrão, não grava)
//   CONFIRM_DEDUPE=YES node scripts/dedupe-members.mjs --apply
// Antes de aplicar, grava snapshot completo das coleções de topo em ../gremio-backup-pre-dedupe-*.json

import { initializeApp } from 'firebase/app';
import { getFirestore, collection, doc, getDocs, deleteDoc } from 'firebase/firestore';
import { writeFileSync } from 'node:fs';

const COLLECTIONS = [
  'accounts', 'categories', 'members', 'entries', 'expenses', 'transfers',
  'member_payments', 'attachments', 'audit_logs', 'settings',
];

const apply = process.argv.includes('--apply');
const confirm = process.env.CONFIRM_DEDUPE === 'YES';

if (apply && !confirm) {
  console.error('Para aplicar, defina CONFIRM_DEDUPE=YES depois de revisar o dry-run e o backup.');
  process.exit(1);
}

const app = initializeApp({
  apiKey: 'AIzaSyDpm6lYVP0S9s1ermR8Fx7V5pLdK7R1Aaw',
  authDomain: 'treme-terra-gremio.firebaseapp.com',
  projectId: 'treme-terra-gremio',
  storageBucket: 'treme-terra-gremio.firebasestorage.app',
  messagingSenderId: '890921860433',
  appId: '1:890921860433:web:0e473c7675fc0bfd6f2770',
});
const db = getFirestore(app);

function identityKey(member) {
  return `${String(member.rank || '').trim().toLowerCase()}|${String(member.name || '').trim().replace(/\s+/g, ' ').toLowerCase()}`;
}

function sumBy(rows, field) {
  return rows.reduce((total, row) => total + (typeof row[field] === 'number' ? row[field] : 0), 0);
}

async function main() {
  console.log(`Modo: ${apply ? 'APLICAR (apagar somente cópias sem pagamento/comprovante)' : 'DRY-RUN (nenhuma gravação)'}`);
  const snapshot = {};
  for (const name of COLLECTIONS) {
    const snap = await getDocs(collection(db, name));
    snapshot[name] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  }

  const members = snapshot.members;
  const payments = snapshot.member_payments;
  const attachments = snapshot.attachments;
  const paymentIds = new Set(payments.map(p => p.id));
  const paymentsByMember = new Map();
  for (const p of payments) paymentsByMember.set(p.memberId, (paymentsByMember.get(p.memberId) || 0) + 1);
  const attByKey = new Map();
  for (const a of attachments) attByKey.set(`${a.entityType}:${a.entityId}`, (attByKey.get(`${a.entityType}:${a.entityId}`) || 0) + 1);

  const byIdentity = new Map();
  for (const m of members) byIdentity.set(identityKey(m), [...(byIdentity.get(identityKey(m)) || []), m]);

  const toDelete = [];
  const keepers = [];
  for (const [key, list] of [...byIdentity].sort()) {
    if (list.length < 2) continue;
    const info = list.map(m => {
      const pays = paymentsByMember.get(m.id) || 0;
      const comprovantes = payments
        .filter(p => p.memberId === m.id)
        .reduce((sum, p) => sum + (attByKey.get(`MEMBER_PAYMENT:${p.id}`) || 0), 0);
      const memberAtt = attByKey.get(`MEMBER:${m.id}`) || 0;
      return { ...m, pays, comprovantes, memberAtt };
    });
    const keeper = [...info].sort((a, b) =>
      (b.pays - a.pays)
      || (b.comprovantes - a.comprovantes)
      || (b.memberAtt - a.memberAtt)
      || String(a.createdAt || '').localeCompare(String(b.createdAt || '')),
    )[0];
    keepers.push(keeper);
    for (const item of info) {
      if (item.id === keeper.id) continue;
      if (item.pays > 0 || item.comprovantes > 0 || item.memberAtt > 0) {
        console.error(`ABORTANDO: cópia ${item.id} (${item.name}) possui pagamento ou comprovante. Revisão manual necessária.`);
        process.exit(1);
      }
      toDelete.push(item);
    }
    console.log(`${key}: manter ${keeper.id} (pag=${keeper.pays}, comprov=${keeper.comprovantes}) | excluir ${info.filter(i => i.id !== keeper.id).map(i => i.id).join(', ')}`);
  }

  const delIds = new Set(toDelete.map(m => m.id));
  const paymentsToDeleted = payments.filter(p => delIds.has(p.memberId));
  const attachmentsToDeleted = attachments.filter(a =>
    (a.entityType === 'MEMBER' && delIds.has(a.entityId))
    || (a.entityType === 'MEMBER_PAYMENT' && payments.some(p => p.id === a.entityId && delIds.has(p.memberId))),
  );
  const preexistingOrphanAttachments = attachments.filter(a =>
    (a.entityType === 'MEMBER' && !members.some(m => m.id === a.entityId))
    || (a.entityType === 'MEMBER_PAYMENT' && !paymentIds.has(a.entityId)),
  );
  if (preexistingOrphanAttachments.length) {
    console.log(`Anexos órfãos pré-existentes (não serão alterados): ${preexistingOrphanAttachments.length}`);
  }

  console.log('\nRESUMO:', {
    membersAntes: members.length,
    membrosUnicos: byIdentity.size,
    paresDuplicados: keepers.length,
    excluir: toDelete.length,
    pagamentos: payments.length,
    comprovantes: attachments.length,
    pagamentosNasCopiasExcluidas: paymentsToDeleted.length,
    anexosNasCopiasExcluidas: attachmentsToDeleted.length,
  });

  if (paymentsToDeleted.length || attachmentsToDeleted.length) {
    console.error('ABORTANDO: há pagamentos ou comprovantes vinculados às cópias a excluir.');
    process.exit(1);
  }

  if (!apply) {
    console.log('Dry-run concluído. Nenhuma gravação executada.');
    return;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = `../gremio-backup-pre-dedupe-${stamp}.json`;
  writeFileSync(backupPath, JSON.stringify(snapshot, null, 2), 'utf8');
  console.log(`Backup completo salvo em: ${backupPath}`);

  for (const item of toDelete) {
    await deleteDoc(doc(db, 'members', item.id));
  }
  console.log(`Documentos excluídos: ${toDelete.length}`);

  const after = await Promise.all(COLLECTIONS.map(async name => [name, (await getDocs(collection(db, name))).docs.map(d => ({ id: d.id, ...d.data() }))]));
  const afterMap = Object.fromEntries(after);
  const failures = [];
  if (afterMap.members.length !== members.length - toDelete.length) failures.push(`members: ${afterMap.members.length}`);
  if (afterMap.member_payments.length !== payments.length) failures.push(`member_payments: ${afterMap.member_payments.length}`);
  if (afterMap.attachments.length !== attachments.length) failures.push(`attachments: ${afterMap.attachments.length}`);
  if (sumBy(afterMap.member_payments, 'amount') !== sumBy(payments, 'amount')) failures.push('soma de pagamentos divergente');
  const missingKeepers = keepers.filter(k => !afterMap.members.some(m => m.id === k.id));
  if (missingKeepers.length) failures.push(`mantenedores ausentes: ${missingKeepers.map(k => k.id).join(', ')}`);
  const brokenPayments = afterMap.member_payments.filter(p => !afterMap.members.some(m => m.id === p.memberId));
  if (brokenPayments.length) failures.push(`pagamentos sem integrante: ${brokenPayments.length}`);

  if (failures.length) {
    console.error('FALHA NA VERIFICAÇÃO:', failures);
    console.error(`Restaure os documentos excluídos a partir de ${backupPath} se necessário.`);
    process.exit(1);
  }
  console.log('Verificação pós-exclusão OK:', {
    members: afterMap.members.length,
    member_payments: afterMap.member_payments.length,
    attachments: afterMap.attachments.length,
  });
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
