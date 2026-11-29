import type { Customer, LedgerEvent, ReminderLog } from '@/types/ledger';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export function createSeedData(nowTs: number = Date.now()): {
  customers: Customer[];
  events: LedgerEvent[];
  reminderLogs: ReminderLog[];
} {
  const customers: Customer[] = [
    {
      id: 'cust-ramesh',
      name: 'Ramesh',
      aliases: ['रमेश', 'ರಮೇಶ್'],
      language: 'hi',
      phone: '9845011223',
      createdAt: nowTs - 60 * DAY,
    },
    {
      id: 'cust-rakesh',
      name: 'Rakesh',
      aliases: ['राकेश', 'ರಾಕೇಶ್'],
      language: 'hi',
      phone: '9845099881',
      createdAt: nowTs - 50 * DAY,
    },
    {
      id: 'cust-suresh',
      name: 'Suresh',
      aliases: ['सुरेश', 'ಸುರೇಶ್'],
      language: 'hi',
      phone: '9880123456',
      createdAt: nowTs - 75 * DAY,
    },
    {
      id: 'cust-mohan',
      name: 'Mohan',
      aliases: ['मोहन', 'ಮೋಹನ್'],
      language: 'hi',
      phone: '9900112233',
      createdAt: nowTs - 40 * DAY,
    },
    {
      id: 'cust-lakshmi',
      name: 'Lakshmi',
      aliases: ['लक्ष्मी', 'ಲಕ್ಷ್ಮಿ'],
      language: 'kn',
      phone: '9740556677',
      createdAt: nowTs - 65 * DAY,
    },
  ];

  const events: LedgerEvent[] = [
    // Suresh: credit ₹1,200 (45 days ago) + credit ₹650 (10 days ago) -> ₹1,850 (₹1,200 overdue)
    {
      id: 'ev-seed-1',
      ts: nowTs - 45 * DAY,
      type: 'sale',
      payment: 'credit',
      customerId: 'cust-suresh',
      amountPaise: 120000,
      deltaPaise: 120000,
      items: [
        { name: 'sona masoori chawal', qty: 15, unit: 'kg' },
        { name: 'sunflower tel', qty: 2, unit: 'litre' },
      ],
    },
    // Lakshmi: credit ₹900 (40 days ago)
    {
      id: 'ev-seed-2',
      ts: nowTs - 40 * DAY,
      type: 'sale',
      payment: 'credit',
      customerId: 'cust-lakshmi',
      amountPaise: 90000,
      deltaPaise: 90000,
      items: [
        { name: 'atta', qty: 10, unit: 'kg' },
        { name: 'toor dal', qty: 3, unit: 'kg' },
      ],
    },
    // Lakshmi: payment ₹200 (20 days ago) -> balance ₹700 (₹700 overdue via FIFO)
    {
      id: 'ev-seed-3',
      ts: nowTs - 20 * DAY,
      type: 'payment',
      customerId: 'cust-lakshmi',
      amountPaise: 20000,
      deltaPaise: -20000,
    },
    // Mohan: credit ₹300 (15 days ago)
    {
      id: 'ev-seed-4',
      ts: nowTs - 15 * DAY,
      type: 'sale',
      payment: 'credit',
      customerId: 'cust-mohan',
      amountPaise: 30000,
      deltaPaise: 30000,
      items: [
        { name: 'chini', qty: 4, unit: 'kg' },
        { name: 'chai patti', qty: 1, unit: 'packet' },
      ],
    },
    // Suresh: credit ₹650 (10 days ago)
    {
      id: 'ev-seed-5',
      ts: nowTs - 10 * DAY,
      type: 'sale',
      payment: 'credit',
      customerId: 'cust-suresh',
      amountPaise: 65000,
      deltaPaise: 65000,
      items: [
        { name: 'atta', qty: 10, unit: 'kg' },
        { name: 'sabun', qty: 4, unit: 'packet' },
      ],
    },
    // Mohan: payment ₹300 (5 days ago) -> balance ₹0
    {
      id: 'ev-seed-6',
      ts: nowTs - 5 * DAY,
      type: 'payment',
      customerId: 'cust-mohan',
      amountPaise: 30000,
      deltaPaise: -30000,
    },
    // Cash sale 4 days ago (populates 7-day chart without changing customer balances)
    {
      id: 'ev-seed-7',
      ts: nowTs - 4 * DAY,
      type: 'sale',
      payment: 'cash',
      customerId: 'cust-mohan',
      amountPaise: 16000,
      deltaPaise: 0,
      items: [{ name: 'doodh aur bread', qty: 2, unit: 'packet' }],
    },
    // Ramesh: credit sale ₹400 (3 days ago) -> balance ₹400
    {
      id: 'ev-seed-8',
      ts: nowTs - 3 * DAY,
      type: 'sale',
      payment: 'credit',
      customerId: 'cust-ramesh',
      amountPaise: 40000,
      deltaPaise: 40000,
      items: [
        { name: 'atta', qty: 5, unit: 'kg' },
        { name: 'tata namak', qty: 2, unit: 'packet' },
        { name: 'Maggi', qty: 4, unit: 'packet' },
      ],
    },
    // Rakesh: credit sale ₹120 (2 days ago) -> balance ₹120
    {
      id: 'ev-seed-9',
      ts: nowTs - 2 * DAY,
      type: 'sale',
      payment: 'credit',
      customerId: 'cust-rakesh',
      amountPaise: 12000,
      deltaPaise: 12000,
      items: [
        { name: 'doodh', qty: 2, unit: 'litre' },
        { name: 'biscuit', qty: 2, unit: 'packet' },
      ],
    },
    // Yesterday cash sale
    {
      id: 'ev-seed-10',
      ts: nowTs - 1 * DAY,
      type: 'sale',
      payment: 'cash',
      amountPaise: 24000,
      deltaPaise: 0,
      items: [{ name: 'tel aur masala', qty: 1, unit: 'packet' }],
    },
    // Today's cash sales so dashboard is lively immediately
    {
      id: 'ev-seed-11',
      ts: nowTs - 2 * HOUR,
      type: 'sale',
      payment: 'cash',
      customerId: 'cust-mohan',
      amountPaise: 9000,
      deltaPaise: 0,
      items: [
        { name: 'doodh', qty: 1, unit: 'litre' },
        { name: 'bread', qty: 1, unit: 'packet' },
      ],
    },
    {
      id: 'ev-seed-12',
      ts: nowTs - 45 * 60 * 1000,
      type: 'sale',
      payment: 'cash',
      amountPaise: 13000,
      deltaPaise: 0,
      items: [
        { name: 'anda', qty: 1, unit: 'dozen' },
        { name: 'Maggi', qty: 2, unit: 'packet' },
      ],
    },
  ];

  const reminderLogs: ReminderLog[] = [
    {
      id: 'rem-seed-1',
      ts: nowTs - 6 * DAY,
      customerId: 'cust-lakshmi',
      overduePaise: 70000,
    },
  ];

  return { customers, events, reminderLogs };
}
