// Migração única e NÃO DESTRUTIVA: copia coleções de topo para groups/cabos_soldados.
// Executar somente após backups B1+B3 e com janela de escrita congelada.
// Requer: npm i --no-save firebase-admin
// Uso:
//   node scripts/migrate-groups.mjs                 # dry-run (padrão, não grava)
//   CONFIRM_MIGRATION=YES node scripts/migrate-groups.mjs --apply
//   GOOGLE_APPLICATION_CREDENTIALS=/caminho/serviceAccount.json
// NUNCA apaga coleções de topo.

import admin from 'firebase-admin';

const COLLECTIONS = [
  'accounts',
  'categories',
  'members',
  'entries',
  'expenses',
  'transfers',
  'member_payments',
  'attachments',
  'audit_logs',
  'settings',
];

const apply = process.argv.includes('--apply');
const confirm = process.env.CONFIRM_MIGRATION === 'YES';
const groupId = 'cabos_soldados';

if (apply && !confirm) {
  console.error('Para aplicar, defina CONFIRM_MIGRATION=YES e confira os backups antes.');
  process.exit(1);
}

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS && !process.env.GCLOUD_PROJECT) {
  console.error('Defina GOOGLE_APPLICATION_CREDENTIALS ou GCLOUD_PROJECT com credencial de admin.');
  process.exit(1);
}

admin.initializeApp({
  credential: process.env.GOOGLE_APPLICATION_CREDENTIALS
    ? admin.credential.cert(process.env.GOOGLE_APPLICATION_CREDENTIALS)
    : admin.credential.applicationDefault(),
});

const db = admin.firestore();
const groupRef = db.collection('groups').doc(groupId);

function sumBy(docs, field) {
  return docs.reduce((total, doc) => {
    const value = doc.data()[field];
    return total + (typeof value === 'number' ? value : 0);
  }, 0);
}

async function main() {
  console.log(`Modo: ${apply ? 'APLICAR (cópia)' : 'DRY-RUN (nenhuma gravação)'}`);
  let failed = false;
  const source = {};
  const destination = {};

  for (const name of COLLECTIONS) {
    const srcSnap = await db.collection(name).get();
    const dstSnap = await db.collection('groups').doc(groupId).collection(name).get();
    source[name] = srcSnap.docs;
    destination[name] = dstSnap.docs;
    console.log(`${name.padEnd(18)} origem=${srcSnap.size} destino=${dstSnap.size}`);
  }

  if (apply) {
    let copied = 0;
    for (const name of COLLECTIONS) {
      const dstByKey = new Map(destination[name].map(d => [d.id, d]));
      for (const doc of source[name]) {
        if (dstByKey.has(doc.id)) continue; // idempotente: não sobrescreve destino existente
        await db.collection('groups').doc(groupId).collection(name).doc(doc.id).set(doc.data());
        copied++;
      }
    }
    console.log(`Documentos copiados: ${copied}`);

    // Verificação pós-cópia: contagens e somas
    for (const name of COLLECTIONS) {
      const dstSnap = await db.collection('groups').doc(groupId).collection(name).get();
      if (dstSnap.size !== source[name].length) {
        console.error(`FALHA: contagem divergente em ${name} (${source[name].length} vs ${dstSnap.size})`);
        failed = true;
      }
    }
    for (const [name, field] of [['accounts', 'balance'], ['entries', 'amount'], ['expenses', 'amount'], ['member_payments', 'amount']]) {
      const srcSum = sumBy(source[name], field);
      const dstDocs = (await db.collection('groups').doc(groupId).collection(name).get()).docs;
      const dstSum = sumBy(dstDocs, field);
      if (srcSum !== dstSum) {
        console.error(`FALHA: soma de ${field} divergente em ${name} (${srcSum} vs ${dstSum})`);
        failed = true;
      }
    }
    const paymentsById = new Map(source.member_payments.map(d => [d.id, d.data()]));
    const entryIds = new Set(source.entries.map(d => d.id));
    for (const [id, data] of paymentsById) {
      if (data.entryId && !entryIds.has(data.entryId)) {
        console.error(`AVISO: member_payments/${id} referencia entryId inexistente ${data.entryId}`);
      }
    }

    if (failed) {
      console.error('Migração NÃO concluída: corrija as divergências antes de ativar o marcador.');
      process.exit(1);
    }

    // Ativa o novo caminho no app somente após verificação OK.
    await groupRef.set({
      id: groupId,
      name: 'Cabos e Soldados',
      slug: groupId,
      migrated: true,
      migratedAt: new Date().toISOString(),
    }, { merge: true });
    await db.collection('groups').doc('sargentos').set({
      id: 'sargentos',
      name: 'Sargentos',
      slug: 'sargentos',
      migrated: true,
      migratedAt: new Date().toISOString(),
    }, { merge: true });
    console.log('OK: groups/cabos_soldados validado e marcador migrated=true gravado.');
    console.log('Coleções de topo permanecem intactas para rollback.');
  } else {
    const accounts = source.accounts;
    console.log(`Soma accounts.balance: ${sumBy(accounts, 'balance')}`);
    console.log(`Soma entries.amount: ${sumBy(source.entries, 'amount')}`);
    console.log(`Soma expenses.amount: ${sumBy(source.expenses, 'amount')}`);
  }
}

main().catch(error => { console.error(error); process.exit(1); });
