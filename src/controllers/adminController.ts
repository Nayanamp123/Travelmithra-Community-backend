import type { Request, Response, NextFunction } from 'express';
import { authenticateAdmin, getAllUsers, changeUserRole, removeUser } from '../services/adminService';
import { queryDatabase } from '../repository/database';
import { sendOtpEmail } from '../services/emailService';
import crypto from 'crypto';

export const pendingOtps = new Map<string, { hash: string; expiresAt: number }>();

export async function sendOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: 'Valid email is required' });
    const otp = String(crypto.randomInt(100000, 1000000));
    pendingOtps.set(email, { hash: crypto.createHash('sha256').update(otp).digest('hex'), expiresAt: Date.now() + 10 * 60 * 1000 });
    await sendOtpEmail(email, otp);
    res.json({ message: 'OTP sent to the email address' });
  } catch (error) { next(error); }
}

export async function verifyOtp(req: Request, res: Response) {
  const email = String(req.body.email || '').trim().toLowerCase();
  const otp = String(req.body.otp || '').trim();
  const saved = pendingOtps.get(email);
  const valid = Boolean(saved && saved.expiresAt > Date.now() && saved.hash === crypto.createHash('sha256').update(otp).digest('hex'));
  if (!valid) return res.status(400).json({ error: 'Invalid or expired OTP' });
  pendingOtps.delete(email);
  res.json({ message: 'OTP verified' });
}

export async function loginAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    const { username, password} = req.body;
    const result = await authenticateAdmin(username, password);
    res.json(result);
  } catch (error) {
    next(error);
  }
}

function getHeaderValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0]?.trim() || '';
  }

  return value?.trim() || '';
}

export function isAdminRequest(req: Request): boolean {
  const username = getHeaderValue(req.headers['x-admin-username']);
  const password = getHeaderValue(req.headers['x-admin-password']);

  const adminUsername =
    process.env.ADMIN_USERNAME?.trim() || 'admin';

  const adminPassword =
    process.env.ADMIN_PASSWORD?.trim() || 'admin';

  return (
    username === adminUsername &&
    password === adminPassword
  );
}
export async function getUsers(req: Request, res: Response, next: NextFunction) {
  try {
    const users = await getAllUsers();
    res.json(users);
  } catch (error) {
    next(error);
  }
}

export async function updateUserRole(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = Number(req.params.userId);
    const { role } = req.body;
    if (!role) {
      return res.status(401).json({ error: 'Role is required' });
    }
    const user = await changeUserRole(userId, role);
    res.json({ message: 'Role updated successfully', user });
  } catch (error) {
    next(error);
  }
}

export async function deleteUser(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = Number(req.params.userId);
    await removeUser(userId);
    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    next(error);
  }
}


// CUSTOMERS
// ======================================================

export async function getCustomers(
  req: Request,
  res: Response
) {
  try {
    const result = await queryDatabase(`
      SELECT
        id,
        name,
        email,
        phone,
        trips,
        joined,
        active,
        created_at AS "createdAt"
      FROM admin_customers
      ORDER BY created_at DESC
    `);

    res.json(result.rows);
  } catch (error) {
    console.error('Get customers error:', error);

    res.status(500).json({
      error: 'Failed to fetch customers',
    });
  }
}

export async function createCustomer(
  req: Request,
  res: Response
) {
  try {
    const {
      name,
      email,
      phone,
      password: customerPassword,
      trips,
      active,
    } = req.body;

    if (!name || !email || !phone) {
      return res.status(400).json({
        error: 'Name, email, and phone are required',
      });
    }

    const joined = new Date().toLocaleDateString('en-IN');

    const result = await queryDatabase(
      `
      INSERT INTO admin_customers
        (
          name,
          email,
          phone,
          password,
          trips,
          joined,
          active
        )
      VALUES
        ($1, $2, $3, $4, $5, $6, $7)
      RETURNING
        id,
        name,
        email,
        phone,
        trips,
        joined,
        active,
        created_at AS "createdAt"
      `,
      [
        name,
        email,
        phone,
        customerPassword || null,
        trips || 0,
        joined,
        active ?? true,
      ]
    );

    return res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Create customer error:', error);

    return res.status(500).json({
      error: 'Failed to create customer',
    });
  }
}

// ======================================================
// BOOKINGS
// ======================================================

export async function getBookings(
  req: Request,
  res: Response
) {
  try {
    const result = await queryDatabase(`
      SELECT
        id,
        customer,
        route,
        date,
        amount,
        received,
        previous,
        adults,
        kids,
        infants,
        executive,
        active,
        payment_mode AS "paymentMode",
        remarks,
        created_at AS "createdAt"
      FROM bookings
      ORDER BY created_at DESC
    `);

    return res.json(result.rows);
  } catch (error) {
    console.error('Get bookings error:', error);

    return res.status(500).json({
      error: 'Failed to fetch bookings',
    });
  }
}

export async function createBooking(
  req: Request,
  res: Response
) {
  try {
    const b = req.body;

    if (
      !b.customer ||
      !b.route ||
      !b.date ||
      !b.executive
    ) {
      return res.status(400).json({
        error:
          'Customer, route, date, and executive are required',
      });
    }

    // Never derive a new booking id from the number of rows in the UI. That
    // value changes after deletes/reloads and can make a new booking overwrite
    // an older one through ON CONFLICT.
    const id = b.id || `TM-${Date.now()}-${crypto.randomInt(1000, 10000)}`;

    const result = await queryDatabase(
      `
      INSERT INTO bookings
        (
          id,
          customer,
          route,
          date,
          amount,
          received,
          previous,
          adults,
          kids,
          infants,
          executive,
          active,
          payment_mode,
          remarks
        )
      VALUES
        (
          $1,
          $2,
          $3,
          $4,
          $5,
          $6,
          $7,
          $8,
          $9,
          $10,
          $11,
          $12,
          $13
        )
      ON CONFLICT (id)
      DO UPDATE SET
        customer = EXCLUDED.customer,
        route = EXCLUDED.route,
        date = EXCLUDED.date,
        amount = EXCLUDED.amount,
        received = EXCLUDED.received,
        previous = EXCLUDED.previous,
        adults = EXCLUDED.adults,
        kids = EXCLUDED.kids,
        infants = EXCLUDED.infants,
        executive = EXCLUDED.executive,
        active = EXCLUDED.active,
        payment_mode = EXCLUDED.payment_mode,
        remarks = EXCLUDED.remarks
      RETURNING
        id,
        customer,
        route,
        date,
        amount,
        received,
        previous,
        adults,
        kids,
        infants,
        executive,
        active,
        payment_mode AS "paymentMode",
        remarks,
        created_at AS "createdAt"
      `,
      [
        id,
        b.customer,
        b.route,
        b.date,
        b.amount || 0,
        b.received || 0,
        b.previous || 0,
        b.adults || 1,
        b.kids || 0,
        b.infants || 0,
        b.executive,
        b.active ?? true,
        b.paymentMode || 'BANK TRANSFER',
        b.remarks || '',
      ]
    );

    return res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Create booking error:', error);

    return res.status(500).json({
      error: 'Failed to create booking',
    });
  }
}

export async function deleteBooking(
  req: Request,
  res: Response
) {
  try {
    const { bookingId } = req.params;

    if (!bookingId) {
      return res.status(400).json({
        error: 'Booking ID is required',
      });
    }

    const result = await queryDatabase(
      `
      DELETE FROM bookings
      WHERE id = $1
      RETURNING id
      `,
      [bookingId]
    );

    if (!result.rowCount) {
      return res.status(404).json({
        error: 'Booking not found',
      });
    }

    return res.json({
      success: true,
      id: result.rows[0].id,
      message: 'Booking deleted successfully',
    });
  } catch (error) {
    console.error('Delete booking error:', error);

    return res.status(500).json({
      error: 'Failed to delete booking',
    });
  }
}

// ======================================================
// REWARDS
// ======================================================

export async function getRewards(
  req: Request,
  res: Response
) {
  try {
    const result = await queryDatabase(`
      SELECT
        id,
        agent,
        traveler,
        booking_id AS "bookingId",
        amount,
        note,
        status,
        created_at AS "createdAt"
      FROM rewards
      ORDER BY created_at DESC
    `);

    return res.json(result.rows);
  } catch (error) {
    console.error('Get rewards error:', error);

    return res.status(500).json({
      error: 'Failed to fetch rewards',
    });
  }
}

export async function createReward(
  req: Request,
  res: Response
) {
  try {
    const {
      agent,
      traveler,
      bookingId,
      amount,
      note,
    } = req.body;

    if (
      !agent ||
      !traveler ||
      Number(amount) <= 0
    ) {
      return res.status(400).json({
        error:
          'Agent, traveler, and a positive reward amount are required',
      });
    }

    const result = await queryDatabase(
      `
      INSERT INTO rewards
        (
          agent,
          traveler,
          booking_id,
          amount,
          note
        )
      VALUES
        ($1, $2, $3, $4, $5)
      RETURNING
        id,
        agent,
        traveler,
        booking_id AS "bookingId",
        amount,
        note,
        status,
        created_at AS "createdAt"
      `,
      [
        agent,
        traveler,
        bookingId || null,
        Number(amount),
        note || '',
      ]
    );

    return res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Create reward error:', error);

    return res.status(500).json({
      error: 'Failed to create reward',
    });
  }
}

export async function updateRewardStatus(
  req: Request,
  res: Response
) {
  try {
    const { id } = req.params;

    const status =
      req.body.status === 'archived'
        ? 'archived'
        : null;

    if (!status) {
      return res.status(400).json({
        error: 'Invalid reward status',
      });
    }

    const result = await queryDatabase(
      `
      UPDATE rewards
      SET status = $1
      WHERE id = $2
      RETURNING id, status
      `,
      [status, id]
    );

    if (!result.rowCount) {
      return res.status(404).json({
        error: 'Reward not found',
      });
    }

    return res.json(result.rows[0]);
  } catch (error) {
    console.error('Update reward error:', error);

    return res.status(500).json({
      error: 'Failed to update reward',
    });
  }
}

export async function deleteReward(req: Request, res: Response) {
  try {
    const result = await queryDatabase('DELETE FROM rewards WHERE id = $1 RETURNING id', [req.params.rewardId]);
    if (!result.rowCount) return res.status(404).json({ error: 'Reward not found' });
    return res.json({ message: 'Reward deleted', id: result.rows[0].id });
  } catch (error) {
    console.error('Delete reward error:', error);
    return res.status(500).json({ error: 'Failed to delete reward' });
  }
}

export async function updateBookingStatus(req: Request, res: Response) {
  try {
    const active = Boolean(req.body.active);
    const result = await queryDatabase(
      `UPDATE bookings SET active = $1 WHERE id = $2
       RETURNING id, customer, route, date, amount, received, previous, adults,
                 kids, infants, executive, active, payment_mode AS "paymentMode", remarks,
                 created_at AS "createdAt"`,
      [active, req.params.bookingId]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Booking not found' });
    return res.json(result.rows[0]);
  } catch (error) {
    console.error('Update booking status error:', error);
    return res.status(500).json({ error: 'Failed to update booking status' });
  }
}
