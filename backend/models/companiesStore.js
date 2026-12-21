const fs = require('fs').promises;
const path = require('path');

const COMPANIES_FILE = path.join(__dirname, '..', 'data', 'companies.json');

async function readCompaniesRaw() {
  try {
    const raw = await fs.readFile(COMPANIES_FILE, 'utf8');
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}

async function writeCompanies(records) {
  await fs.mkdir(path.dirname(COMPANIES_FILE), { recursive: true });
  await fs.writeFile(COMPANIES_FILE, JSON.stringify(records, null, 2), 'utf8');
}

function normalizeName(value) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

function normalizeSupplierIds(raw, knownIds) {
  if (!Array.isArray(raw)) return [];
  const allowed = knownIds instanceof Set ? knownIds : null;
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const id = String(item ?? '').trim();
    if (!id || seen.has(id)) continue;
    if (allowed && !allowed.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function normalizeCompany(row, knownSupplierIds) {
  const name = normalizeName(row.name);
  const contact = String(row.contact ?? '').trim();
  const email = String(row.email ?? '').trim();
  const address = String(row.address ?? '').trim();
  const supplierIds = normalizeSupplierIds(row.supplierIds, knownSupplierIds);
  return {
    ...row,
    name,
    contact,
    email,
    address,
    supplierIds,
  };
}

async function readCompanies(knownSupplierIds) {
  const existing = await readCompaniesRaw();
  return existing.map((row) => normalizeCompany(row, knownSupplierIds)).filter((row) => row.name);
}

function findDuplicate(records, name, excludeId = '') {
  const key = normalizeName(name).toLowerCase();
  if (!key) return null;
  return (
    records.find((r) => r.id !== excludeId && normalizeName(r.name).toLowerCase() === key) || null
  );
}

/** Keep a supplier on at most one company. */
function reassignSuppliers(companies, companyId, supplierIds) {
  const owned = new Set(supplierIds);
  return companies.map((company) => {
    if (company.id === companyId) {
      return { ...company, supplierIds: [...supplierIds] };
    }
    const nextIds = (company.supplierIds || []).filter((id) => !owned.has(id));
    if (nextIds.length === (company.supplierIds || []).length) return company;
    return { ...company, supplierIds: nextIds, updatedAt: new Date().toISOString() };
  });
}

function withSupplierSummaries(company, distributors) {
  const byId = new Map((Array.isArray(distributors) ? distributors : []).map((d) => [d.id, d]));
  const suppliers = (company.supplierIds || [])
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((d) => ({
      id: d.id,
      name: String(d.name ?? '').trim(),
      contact: String(d.contact ?? '').trim(),
    }));
  return {
    ...company,
    suppliers,
    supplierNames: suppliers.map((s) => s.name).filter(Boolean),
  };
}

module.exports = {
  readCompanies,
  writeCompanies,
  normalizeName,
  normalizeSupplierIds,
  normalizeCompany,
  findDuplicate,
  reassignSuppliers,
  withSupplierSummaries,
  COMPANIES_FILE,
};
