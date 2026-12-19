// Only the account fields the simple app uses.
export interface User {
  id: string;
  email: string;
  name: string;
  theme: 'light' | 'dark' | 'system';
}
