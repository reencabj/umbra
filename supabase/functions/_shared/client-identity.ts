export function clientUsername(value: string) {
  const username = value.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{2,31}$/.test(username))
    throw Error(
      "El usuario debe tener entre 3 y 32 caracteres: letras, números, guion o guion bajo.",
    );
  return username;
}

export function clientEmail(username: string) {
  return `${clientUsername(username)}@clientes.umbra.invalid`;
}
