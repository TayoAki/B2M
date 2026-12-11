import { config } from './config.ts';

export type Section = { title: string; body: string[] };

export const privacy: Section[] = [
  {
    title: 'The short version',
    body: [
      `${config.appName} works without an account; then your measurements, sizes and suit designs stay on your phone. You can choose to sign in, which saves them to your Nyoni Couture account. If you use the camera scan, your measurements are worked out on your phone; the photos never leave it.`,
    ],
  },
  {
    title: 'What we collect',
    body: [
      'Height, weight and fit preference that you type in. Stored on your phone.',
      'Body measurements, either read from your scan or typed in by you. Stored on your phone.',
      'Suit designs you save. Stored on your phone.',
      'Scan photos: one front and one side photo, taken only when you tap the camera button and only after you agree on the screen before the camera.',
      'We do not collect your name, email address, contacts, location or advertising identifiers, and the app contains no analytics or advertising trackers.',
    ],
  },
  {
    title: 'How scan photos are handled',
    body: [
      'Scan photos are measured on your phone by a body-reading model that runs inside the app (Google’s MediaPipe, downloaded from our website). Each photo is read for body points and an outline, then discarded straight away. Photos are never uploaded, stored or seen by us or anyone else.',
      'Only the resulting measurements are kept, on your phone, and in your account if you sign in. No AI service receives your photos, your height or your weight.',
      'Only the resulting measurements are sent back to your phone. Our server keeps no copy of them. To limit abuse, it briefly holds the network address of the request in memory.',
      'You can use the app without the camera by typing your measurements or by using the height and weight estimate.',
      'If you ask for an AI photo of a suit design, only the design choices (colour, cloth, cut) are sent to the AI provider to make the picture. No photos of you and no measurements are sent.',
    ],
  },
  {
    title: 'Your account',
    body: [
      'Signing in is optional. Your app account is your Nyoni Couture customer account on nyonicouture.com: signing in with a new email creates one, and signing in with an existing email uses the account you already have.',
      'You sign in with a 6-digit code we email you, or with Sign in with Apple. If you use Apple and choose to hide your email, we use the private relay address Apple gives us.',
      'While you are signed in, your measurements, sizes, fit preference and suit design choices are saved to your account so they come back on other phones. Photos of you are never saved; AI suit photos stay on the phone that made them.',
      'We look for Square customer records with the same email, so purchases and invoices from our stores can reach your phone.',
      'You can delete your account in Settings at any time. This deletes your account on nyonicouture.com and the sizes and designs saved to it. Orders and invoices stay in our sales records, as the law requires.',
    ],
  },
  {
    title: 'Notifications',
    body: [
      'If you turn notifications on, your phone gives us a push token (an address for sending notifications, not your phone number). Our server keeps it with a random ID for this install of the app and the kinds of message you chose: order updates, reminders, and new arrivals and offers. Offers are only sent if you switch them on, and you can switch any of them off in Settings at any time.',
      'If you opt in to new arrivals and offers, we choose which ones to send you using your jacket size from the app, the store you picked, whether you have scanned, how recently you used the app, and what you have bought in the app or on our website. We count when an offer is opened, so we can send fewer that nobody wants.',
      'If you ask to be told when a size is back in stock, we keep that request until it is back, then send one notification and delete it.',
      'Reminders, such as re-measuring every six months, are scheduled on your phone and do not use our server. Fitting reminders (the day before and two hours before) are sent by our server.',
      'Our server keeps a copy of the last 50 notifications sent to this install, so you can read them again under Notifications. Deleting your data removes them.',
      'Notifications are delivered through Expo and Apple or Google, who see only the message being sent.',
    ],
  },
  {
    title: 'Shopping',
    body: [
      'The shop shows Nyoni Couture products and stock from our Square account. When you buy, you pay on Square’s secure checkout page; we never see your card details. Square’s privacy policy covers the information you give at checkout.',
      'Our server records which orders were placed from this install of the app, so it can show them under My orders and send updates. When an order is paid, Square tells us which Square customer paid, and we remember that link so invoices from Nyoni Couture can reach the same phone.',
      'Your bag and saved items are kept on your phone. If you sign in, saved items are also backed up to your account.',
    ],
  },
  {
    title: 'Fittings',
    body: [
      'When you book a fitting, the name, email, phone number and note you enter go to Nyoni Couture’s booking system, run by Square, which creates or updates your customer record and emails your confirmation. Our server keeps the booking’s time, store, service and status with this install’s ID, so it can show your fittings and send reminders and changes.',
      'Some appointments, such as bespoke suits, need a deposit. You pay it on Square’s secure checkout page. If it isn’t paid within an hour, the time is released. If you cancel in the app 24 hours or more before the appointment, the deposit is refunded to your card automatically; within 24 hours, it is kept, as the store’s policy says.',
      'A custom suit can also be paid in full when you book its appointment, on the same secure page. Cancel 24 hours or more before the appointment and the whole amount is refunded automatically; within 24 hours, the deposit amount is kept and the rest refunded. Your tailor checks every measurement at the appointment before anything is cut.',
      'When you order a suit you designed, we send the store a design sheet: the AI photo of the suit, your choices, your sizes and body measurements, your name, and the appointment time. It is kept on our server at a private link included in the booking, and deleted when the appointment is cancelled or you delete your data.',
      'Deleting your data removes the booking links from our server. The appointment itself stays in Nyoni Couture’s calendar until you or the store cancel it.',
    ],
  },
  {
    title: 'Tailor checks',
    body: [
      'To make the scan more accurate, Nyoni Couture tailors can compare a scan with a tape measure. This only happens when a tailor enters a staff code and you agree on the screen. It sends your scan readings, the tape measurements, your height, weight, fit preference and best-fitting sizes to our server, where they are stored to tune the scan. It never includes photos, your name or contact details.',
    ],
  },
  {
    title: 'Sharing',
    body: [
      'We do not sell or share your data with advertisers or data brokers. Data leaves your phone only for notifications and shopping described above, or when you choose to share your size card or a design using your phone\'s share sheet.',
    ],
  },
  {
    title: 'Deleting your data',
    body: [
      'Open Settings and tap "Delete all my data" to erase everything the app has stored. Deleting the app does the same. Deleting your data also removes this phone’s notification settings and order links from our server. Orders you paid for remain with Nyoni Couture, as needed for sales records. Tailor-check records are not linked to your name or phone; to have one removed, contact us with the date and time of your fitting.',
    ],
  },
  {
    title: 'Children',
    body: ['The app is intended for adults and is not directed at children under 13. Do not scan anyone under 18.'],
  },
  {
    title: 'Changes and contact',
    body: [
      `If this policy changes, the new version will appear here with a new date. Questions: ${config.supportEmail}.`,
    ],
  },
];

export const terms: Section[] = [
  {
    title: 'Using the app',
    body: [
      `The ${config.appName} app is provided by ${config.company} free of charge for personal use. By using it you agree to these terms.`,
    ],
  },
  {
    title: 'Accounts',
    body: [
      'Your app account is your Nyoni Couture customer account and is covered by the website terms as well. Keep access to your email or Apple ID secure, since sign-in codes are sent there.',
    ],
  },
  {
    title: 'Sizes are estimates',
    body: [
      'Measurements from photos, and from height and weight, are estimates. Sizing also varies between brands. Check a brand\'s own size chart, and confirm measurements with a tape or a tailor before placing a made-to-measure or non-returnable order.',
      'Purchases in the app are sales by Nyoni Couture, paid through Square, and are covered by Nyoni Couture’s store policies on returns and alterations. Stock shown in the app is updated every few minutes and may change before you pay.',
    ],
  },
  {
    title: 'Scans',
    body: [
      'Only scan yourself, or an adult who has agreed to it. Stay clothed for scan photos. Do not submit photos of anyone under 18.',
      'This is not a medical or health app. Do not use its measurements for medical purposes.',
    ],
  },
  {
    title: 'Liability',
    body: [
      'The app is provided "as is", without warranties of any kind. To the extent the law allows, we are not liable for losses arising from use of the app, including garments that do not fit.',
    ],
  },
  {
    title: 'Contact',
    body: [`Questions about these terms: ${config.supportEmail}.`],
  },
];
