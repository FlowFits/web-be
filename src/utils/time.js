/**
 * Helper tanggal/waktu sederhana untuk alur weekly plan.
 *
 * Catatan: backend dan MySQL diasumsikan memakai timezone yang sama
 * (lihat APP_TIMEZONE di .env). Untuk MVP kita memakai waktu lokal server
 * agar konsisten dengan NOW() di MySQL.
 */

const DAY_NAMES = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

function pad(value) {
  return String(value).padStart(2, '0');
}

function dateString(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function dateTimeString(date = new Date()) {
  return `${dateString(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * Normalisasi DATE dari MySQL (bisa berupa Date object atau string) menjadi
 * "YYYY-MM-DD". Dipakai saat menulis ulang nilai tanggal ke query lain.
 */
function dateOnly(value) {
  if (value == null) return null;
  if (value instanceof Date) return dateString(value);
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : dateString(parsed);
}

function parseDate(value) {
  if (value instanceof Date) return new Date(value.getTime());
  const [y, m, d] = String(value).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addDays(value, days) {
  const date = parseDate(value);
  date.setDate(date.getDate() + days);
  return dateString(date);
}

function dayOfWeek(value) {
  return DAY_NAMES[parseDate(value).getDay()];
}

function dayOfWeekIndex(value) {
  return parseDate(value).getDay();
}

/**
 * Senin berikutnya pada jam tertentu (waktu lokal server).
 * Kalau hari ini Senin dan jam target belum lewat, pakai hari ini.
 */
function nextWeekdayAt(weekday, hour, minute = 0, from = new Date()) {
  const result = new Date(from.getTime());
  result.setSeconds(0, 0);
  result.setHours(hour, minute, 0, 0);

  const current = result.getDay();
  let delta = (weekday - current + 7) % 7;
  if (delta === 0 && result.getTime() <= from.getTime()) {
    delta = 7;
  }
  result.setDate(result.getDate() + delta);
  return result;
}

function isPast(dateTime) {
  if (!dateTime) return false;
  const value = dateTime instanceof Date ? dateTime : new Date(String(dateTime).replace(' ', 'T'));
  return value.getTime() <= Date.now();
}

function startOfWeekMonday(value = new Date()) {
  const date = parseDate(value);
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + diff);
  return dateString(date);
}

module.exports = {
  DAY_NAMES,
  dateString,
  dateTimeString,
  dateOnly,
  parseDate,
  addDays,
  dayOfWeek,
  dayOfWeekIndex,
  nextWeekdayAt,
  isPast,
  startOfWeekMonday,
};
