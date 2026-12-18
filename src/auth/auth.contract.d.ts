// Public wire types. Runtime validation lives in auth.dto.ts.
export type AccountRole = 'USER' | 'ADMIN';
export interface LoginDto {
  email: string;
  password: string;
}
export interface RegisterDto extends LoginDto {
  displayName?: string;
}
export interface Principal {
  userId: string;
  role: AccountRole;
}
export interface CurrentUserDto {
  id: string;
  email: string;
  displayName: string | null;
  role: AccountRole;
}
export interface AuthResponseDto {
  user: CurrentUserDto;
  csrfToken: string;
}
