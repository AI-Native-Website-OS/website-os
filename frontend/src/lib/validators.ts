export function isValidPhone(phone: string): boolean {
  return /^1[3-9]\d{9}$/.test(phone);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export type AccountMode = 'register' | 'password' | 'sms';

export function accountIssues(mode: AccountMode, values: Record<string, string>) {
  const issues: Record<string,string> = {};
  const { username = '', password = '', confirmPassword, phone = '', code = '', email = '' } = values;
  if (mode !== 'sms') {
    if (!username.trim()) issues.username = 'required';
    else if (mode === 'register' && (username.length < 3 || username.length > 50)) issues.username = 'usernameLength';
    if (!password.trim()) issues.password = 'required';
    else if (mode === 'register' && (password.length < 6 || password.length > 100)) issues.password = 'passwordLength';
  }
  if (mode !== 'password') {
    if (!isValidPhone(phone)) issues.phone = 'phoneInvalid';
    if (!/^[0-9]{6}$/.test(code)) issues.code = 'codeFormat';
  }
  if (mode === 'register') {
    if (!confirmPassword || password !== confirmPassword) issues.confirmPassword = 'passwordMismatch';
    if (email && !isValidEmail(email)) issues.email = 'emailInvalid';
  }
  return issues;
}

export function passwordFeedback(value: string) {
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter(re => re.test(value)).length;
  if (value.length >= 12 && kinds >= 3) return 'passwordStrong';
  if (value.length >= 8 && kinds >= 2) return 'passwordMedium';
  return 'passwordWeak';
}
