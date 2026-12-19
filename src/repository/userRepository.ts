import type { User } from '../types';
import { queryDatabase } from './database';

type UserRow = {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  avatar: string | null;
  referral_code: string;
  referred_by: number | null;
  role: string;
  sales_executive?: string | null;
  created_at?: string;
  updated_at?: string;
  referred_by_name?: string | null;
  date_of_birth?: string | null;
  age?: number | null;
};

type CreateUserData = {
  name: string;
  email: string;
  username: string;
  phone: string;
  avatar?: string | null;
  termsAccepted: boolean;
  consultantId: string;
  passwordHash: string;
  referralCode: string;
  referredBy: number | null;
  role: string;
  salesExecutive?: string | null;
  dateOfBirth?: string | null;
};

function mapUserRow(row: UserRow): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone ?? null,
    avatar: row.avatar ?? null,
    referralCode: row.referral_code,
    referredBy: row.referred_by ?? null,
    role: row.role,
    salesExecutive: row.sales_executive ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    referredByName: row.referred_by_name ?? null,
    dateOfBirth: row.date_of_birth ?? null,
    age: row.age ?? null,
  };
}

export async function findUserByEmail(email: string): Promise<User | null> {
  const result = await queryDatabase<UserRow>(
    'SELECT id, name, email, avatar, referral_code, referred_by, role FROM users WHERE email = $1',
    [email]
  );
  return result.rows.length > 0 ? mapUserRow(result.rows[0]) : null;
}

export async function updateUserSalesExecutive(userId: number, salesExecutive: string | null): Promise<User | null> {
  const result = await queryDatabase<UserRow>(
    'UPDATE users SET sales_executive = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING id, name, email, avatar, referral_code, referred_by, role, sales_executive, created_at, updated_at',
    [salesExecutive || null, userId]
  );
  return result.rows.length > 0 ? mapUserRow(result.rows[0]) : null;
}

export async function findUserByCredentials(email: string, passwordHash: string): Promise<User | null> {
  const result = await queryDatabase<UserRow>(
    'SELECT id, name, email, phone, avatar, referral_code, referred_by, role FROM users WHERE (LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($1)) AND password = $2',
    [email, passwordHash]
  );
  return result.rows.length > 0 ? mapUserRow(result.rows[0]) : null;
}

export async function findUserByReferralCode(code: string): Promise<{ id: number } | null> {
  const result = await queryDatabase<{ id: number }>('SELECT id FROM users WHERE referral_code = $1', [code]);
  return result.rows.length > 0 ? result.rows[0] : null;
}

export async function insertUser(data: CreateUserData): Promise<User> {
  const result = await queryDatabase<UserRow>(
    'INSERT INTO users (name, email, username, phone, avatar, password, referral_code, referred_by, role, consultant_id, terms_accepted, terms_version, terms_accepted_at, sales_executive, date_of_birth) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, CURRENT_TIMESTAMP, $13, $14) RETURNING id, name, email, avatar, referral_code, referred_by, role, consultant_id, sales_executive',
    [data.name, data.email, data.username, data.phone, data.avatar || null, data.passwordHash, data.referralCode, data.referredBy, data.role, data.consultantId, data.termsAccepted, 'agent-rules-v1', data.salesExecutive || null, data.dateOfBirth || null]
  );
  return mapUserRow(result.rows[0]);
}

export async function findUserById(userId: number): Promise<User | null> {
  const result = await queryDatabase<UserRow>(
    'SELECT id, name, email, avatar, referral_code, referred_by, role FROM users WHERE id = $1',
    [userId]
  );
  return result.rows.length > 0 ? mapUserRow(result.rows[0]) : null;
}

export async function findAllUsersWithReferrer(): Promise<User[]> {
  const result = await queryDatabase<UserRow>(
    `SELECT u.id, u.name, u.email, u.avatar, u.phone, u.role, u.sales_executive, u.created_at, u.referral_code, u.referred_by, u.date_of_birth,
            CASE WHEN u.date_of_birth IS NOT NULL THEN DATE_PART('year', AGE(CURRENT_DATE, u.date_of_birth))::int ELSE NULL END AS age,
            r.name AS referred_by_name
     FROM users u
     LEFT JOIN users r ON u.referred_by = r.id
     ORDER BY u.name ASC`
  );
  return result.rows.map(mapUserRow);
}

export async function updateUserProfile(
  userId: number,
  name: string,
  email: string,
  avatar?: string | null
): Promise<User | null> {
  const result = await queryDatabase<UserRow>(
    'UPDATE users SET name = $1, email = $2, avatar = $3, updated_at = CURRENT_TIMESTAMP WHERE id = $4 RETURNING id, name, email, avatar, referral_code, referred_by, role',
    [name, email, avatar ?? null, userId]
  );
  return result.rows.length > 0 ? mapUserRow(result.rows[0]) : null;
}

export async function updateUserRole(userId: number, role: string): Promise<User | null> {
  const result = await queryDatabase<UserRow>(
    'UPDATE users SET role = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING id, name, email, avatar, referral_code, referred_by, role',
    [role, userId]
  );
  return result.rows.length > 0 ? mapUserRow(result.rows[0]) : null;
}

export async function deleteUserById(userId: number): Promise<User | null> {
  const result = await queryDatabase<UserRow>('DELETE FROM users WHERE id = $1 RETURNING id, name, email, avatar, referral_code, referred_by, role', [userId]);
  return result.rows.length > 0 ? mapUserRow(result.rows[0]) : null;
}

export async function referralCodeExists(code: string): Promise<boolean> {
  const result = await queryDatabase<{ id: number }>('SELECT id FROM users WHERE referral_code = $1', [code]);
  return result.rows.length > 0;
}

export async function findAdminCustomerByCredentials(name: string, password: string): Promise<User | null> {
  const result = await queryDatabase<{
    id: number;
    name: string;
    email: string;
    password: string | null;
    active: boolean;
  }>(
    `SELECT id, name, email, password, active
     FROM admin_customers
     WHERE LOWER(TRIM(name)) = LOWER(TRIM($1))
       AND password = $2
       AND active = TRUE
     LIMIT 1`,
    [name, password]
  );

  const customer = result.rows[0];
  if (!customer) return null;

  return {
    id: customer.id,
    name: customer.name,
    email: customer.email,
    avatar: null,
    referralCode: '',
    referredBy: null,
    role: 'customer',
  };
}

export async function findApprovedBookingsForCustomer(name: string) {
  const result = await queryDatabase(
    `SELECT id, customer, route, date, amount, received, previous, adults, kids, infants,
            executive, active, payment_mode AS "paymentMode", remarks
     FROM bookings
     WHERE LOWER(TRIM(customer)) = LOWER(TRIM($1)) AND active = TRUE
     ORDER BY date DESC`,
    [name]
  );
  return result.rows;
}
