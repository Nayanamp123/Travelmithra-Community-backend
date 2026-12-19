import type { User } from '../types';
import { queryDatabase } from './database';

type AdminUserRow = {
  id:  number;
  name: string;
  email: string;
  phone: string | null;
  avatar: string | null;
  referral_code: string;
  referred_by: number | null;
  role: string;
  created_at?: string;
  updated_at?: string;
  referred_by_name?: string | null;
  sales_executive?: string | null;
  date_of_birth?: string | null;
  age?: number | null;
};

function mapUserRow(row: AdminUserRow): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone ?? null,
    avatar: row.avatar ?? null,
    referralCode: row.referral_code,
    referredBy: row.referred_by ?? null,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    referredByName: row.referred_by_name ?? null,
    salesExecutive: row.sales_executive ?? null,
    dateOfBirth: row.date_of_birth ?? null,
    age: row.age ?? null,
  };
}

export async function findAllUsersWithReferrer(): Promise<User[]> {
  const result = await queryDatabase<AdminUserRow>(
    `SELECT u.id, u.name, u.email, u.phone, u.avatar, u.role, u.sales_executive, u.date_of_birth,
            CASE WHEN u.date_of_birth IS NOT NULL THEN DATE_PART('year', AGE(CURRENT_DATE, u.date_of_birth))::int ELSE NULL END AS age,
            u.created_at, u.referral_code, u.referred_by, r.name AS referred_by_name
     FROM users u
     LEFT JOIN users r ON u.referred_by = r.id
     ORDER BY u.name ASC`
  );

  return result.rows.map(mapUserRow);
}

export async function updateUserRoleInRepository(userId: number, role: string): Promise<User | null> {
  const result = await queryDatabase<AdminUserRow>(
    'UPDATE users SET role = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING id, name, email, phone, avatar, referral_code, referred_by, role, created_at, updated_at',
    [role, userId]
  );

  return result.rows.length > 0 ? mapUserRow(result.rows[0]) : null;
}

export async function deleteUserById(userId: number): Promise<User | null> {
  const result = await queryDatabase<AdminUserRow>(
    'DELETE FROM users WHERE id = $1 RETURNING id, name, email, phone, avatar, referral_code, referred_by, role, created_at, updated_at',
    [userId]
  );

  return result.rows.length > 0 ? mapUserRow(result.rows[0]) : null;
}
