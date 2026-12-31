import { z } from 'zod';

const NAME_RULE = 'O nome deve ter de 1 a 100 caracteres.';
const PASSWORD_RULE = 'A senha deve ter de 8 a 128 caracteres.';

/** The API's bounds (`UserEntity.checkPassword`, the name's 1..100): checked before sending (ACC-03). */
export const password = z
  .string()
  .min(8, PASSWORD_RULE)
  .max(128, PASSWORD_RULE);

export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Informe o e-mail.'),
  password: z.string().min(1, 'Informe a senha.'),
});
export type LoginForm = z.infer<typeof loginSchema>;

export const signupSchema = z.object({
  name: z.string().trim().min(1, NAME_RULE).max(100, NAME_RULE),
  email: z.string().trim().min(1, 'Informe o e-mail.'),
  password,
});
export type SignupForm = z.infer<typeof signupSchema>;

export const forgotSchema = z.object({
  email: z.string().trim().min(1, 'Informe o e-mail.'),
});
export type ForgotForm = z.infer<typeof forgotSchema>;

export const resetCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'O código tem 6 dígitos.'),
  password,
});
export type ResetCodeForm = z.infer<typeof resetCodeSchema>;

export const resetLinkSchema = z.object({ password });
export type ResetLinkForm = z.infer<typeof resetLinkSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Informe a senha atual.'),
  newPassword: password,
});
export type ChangePasswordForm = z.infer<typeof changePasswordSchema>;
