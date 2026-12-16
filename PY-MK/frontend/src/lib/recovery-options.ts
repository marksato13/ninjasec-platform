// Mostrar el correo cuando el entorno ya tenga SMTP y RECOVERY_ORIGIN probados.
export const recoveryEmailEnabled = process.env.NEXT_PUBLIC_RECOVERY_EMAIL_ENABLED === "true";
