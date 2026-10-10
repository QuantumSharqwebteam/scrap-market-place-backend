// Shared request validators. Keep in sync with frontend/src/utils/validators.js.

const NAME_RE = /^\p{L}[\p{L}\s.'-]{1,49}$/u;
const PLACE_RE = /^\p{L}[\p{L}\s.'-]{1,59}$/u;
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,24}$/;

// Misspelled consumer domains (123gmail.com, gmail1.com, gmaill.com ...). Real gmail.com is untouched.
const TYPO_DOMAIN_RES = [
  /^\d+(?:gmail|googlemail|yahoo|hotmail|outlook|rediffmail)\./, // 123gmail.com
  /^(?:gmail|googlemail|yahoo|hotmail|outlook|rediffmail)\d+\./, // gmail1.com
  /^(?:gmaill+|gmial|gmai|gmal|gnail|yaho|yahooo|hotmial|hotmal|outlok)\.[a-z]+$/, // gmaill.com, yaho.com
];
const hasTypoDomain = (email) => {
  const domain = String(email || '').trim().toLowerCase().split('@')[1] || '';
  return TYPO_DOMAIN_RES.some((re) => re.test(domain));
};

export const isValidName = (value) => NAME_RE.test(String(value || '').trim());
export const isValidPlace = (value) => PLACE_RE.test(String(value || '').trim());
export const isValidEmail = (value) => EMAIL_RE.test(String(value || '').trim()) && !hasTypoDomain(value);
export const hasEmailTypoDomain = hasTypoDomain;

export const NAME_ERROR = 'Full name can only contain letters, spaces, periods, hyphens and apostrophes (2 to 50 characters)';
export const EMAIL_ERROR = 'Please enter a valid email address (e.g. name@company.com). Check the domain for typos';
export const placeError = (label) => `${label} can only contain letters, spaces, periods, hyphens and apostrophes`;
