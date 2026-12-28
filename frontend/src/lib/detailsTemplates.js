// Ready-made texts for "Details & terms". They are a starting point in plain words, not legal advice (the window says so).
// {organization}, {recipient}, {year}… are filled in from the About page when the file is shared; what is still empty is pointed out before that.
const P = (share, commercial, modify, publish, ai, credit) => ({ share, commercial, modify, publish, ai, credit });
const lines = (...p) => p.join('\n\n');

export const TEXTS = {
  use: { title: 'Terms of use', icon: 'clipboard', hint: 'What the receiver may do with it', body: lines(
    'You may open this project in SceneClaw and use it for the purpose it was sent for.',
    'You may not sell it, rent it out, or present it as your own work.',
    'If these terms do not cover something you want to do, ask {organization} first ({email}).',
    'If you do not agree with these terms, do not import the project and delete the file.') },
  nda: { title: 'Non-disclosure agreement', icon: 'lock', hint: 'Keep it secret, do not share it', body: lines(
    'This agreement is between {organization} (“the sender”) and {recipient} (“the receiver”).',
    '1. What is confidential\nThis file and everything in it: the workflow, prompts, scripts, media, voices, designs, notes, and anything the sender explains about them.',
    '2. What the receiver agrees to\n• Use it only for the purpose it was sent for.\n• Do not show, send, upload or publish it, in full or in part, without written permission from the sender.\n• Share it inside the receiver’s own organization only with people who need it and who are bound by the same duty.\n• Protect it with the same care as the receiver’s own confidential work.\n• Do not give it to an AI service that may keep it or learn from it.',
    '3. What is not confidential\nInformation that is public without a breach of this agreement, that the receiver already had, that the receiver developed independently, or that a third party was free to give. If a law or a court demands disclosure, the receiver tells the sender first where that is allowed.',
    '4. If something goes wrong\nThe receiver tells the sender without delay if the file was lost, or was seen by somebody who should not have it.',
    '5. How long it lasts\nThese duties start when the receiver accepts them and last for [number] years. When the sender asks, the receiver deletes the file and all copies.',
    '6. Ownership\nNothing here transfers any rights to the receiver. This agreement is governed by the laws of [country or state].') },
  compliance: { title: 'Compliance', icon: 'check', hint: 'Rules the receiver has to follow', body: lines(
    'The receiver uses this project in line with the laws and the internal rules that apply to them, including those on data protection, copyright and advertising.',
    'Videos made with it may contain AI-generated pictures or voices. Where a law or a platform asks for it, the receiver labels them as AI-generated.',
    'Voices and faces of real people are used only as far as those people agreed to it.',
    'The receiver keeps a record of who got access to this file and shows it to {organization} on request.') },
  privacy: { title: 'Personal data', icon: 'eye', hint: 'Names, faces or voices of people inside', body: lines(
    'This project may contain personal data, such as names, faces or recorded voices.',
    'Use that data only for the purpose this project was sent for, keep it no longer than needed, and do not combine it with other data about the same people.',
    'Send questions, or a request from a person to see or delete their data, to {organization} ({email}).') },
  third: { title: 'Material from others', icon: 'puzzle', hint: 'Music, fonts or stock with their own terms', body: lines(
    'Some parts of this project belong to other people and keep their own terms. The license of this project does not cover them:',
    '• [Music: title, author, license]\n• [Fonts: name, license]\n• [Stock pictures or footage: source, license]',
    'Check these terms before you publish a video that uses them.') },
  delivery: { title: 'Delivery and use', icon: 'box', hint: 'What a client gets, and from when', body: lines(
    '{organization} made this project for {recipient}.',
    'After full payment, {recipient} may use, change and publish the videos made with this project for their own business, without a time limit.',
    'The project file itself (workflow, prompts and templates) may not be sold or passed on to others.',
    '{organization} may show the finished videos as a work sample, unless {recipient} objects in writing.') },
  study: { title: 'Rules for learners', icon: 'transcript', hint: 'Course files for personal study', body: lines(
    'This project is course material from {organization}. It is for your own learning.',
    'You may open it, take it apart, change it and use what you learn in your own work.',
    'You may not upload the material itself, resell it, or use it to teach your own course.') },
  review: { title: 'Review copy', icon: 'eye', hint: 'Look at it, give feedback, delete it', body: lines(
    'This is an unfinished copy for feedback. Things in it may still be wrong or change.',
    'Please do not publish, quote or pass it on. Send your comments to {author} ({email}).',
    'Delete the file when the review is over.') },
  warranty: { title: 'No warranty', icon: 'alert', hint: 'It comes as it is', body: lines(
    'This project is provided as it is. {organization} does not promise that it works for a particular purpose or that it is free of errors.',
    'As far as the law allows, {organization} is not liable for damage that comes from using it.') },
};
export const text = (kind) => ({ id: Math.random().toString(36).slice(2, 10), kind, title: TEXTS[kind]?.title || '', body: TEXTS[kind]?.body || '' });

// set: what a template changes. The About page (title, author, receiver) always stays as it is.
export const TEMPLATES = [
  { id: 'rights', name: 'All rights reserved', icon: 'file', hint: 'Your work stays yours. A short notice and simple terms.', license: 'arr', level: '', permissions: P('no', 'no', 'ask', 'ask', 'no', 'yes'), texts: ['use'], accept: { required: false } },
  { id: 'nda', name: 'Confidential, with NDA', icon: 'lock', hint: 'Not to be shared. The receiver has to agree before importing.', license: 'arr', level: 'confidential', permissions: P('no', 'no', 'no', 'no', 'no', ''), texts: ['nda'], accept: { required: true, askName: true, statement: 'I have read the non-disclosure agreement and I agree to it.' } },
  { id: 'client', name: 'Client delivery', icon: 'box', hint: 'The client may use and publish the videos, not resell the project.', license: 'arr', level: '', permissions: P('no', 'yes', 'yes', 'yes', 'no', 'no'), texts: ['delivery', 'warranty'], accept: { required: true, askName: false, statement: '' } },
  { id: 'course', name: 'Course material', icon: 'transcript', hint: 'For learners: study it and change it, no reselling.', license: 'arr', level: '', permissions: P('no', 'no', 'yes', 'ask', 'no', 'yes'), texts: ['study'], accept: { required: true, askName: false, statement: '' } },
  { id: 'internal', name: 'Internal use only', icon: 'folder', hint: 'For your own team, with compliance and personal data rules.', license: 'arr', level: 'internal', permissions: P('no', 'no', 'yes', 'ask', 'no', ''), texts: ['compliance', 'privacy'], accept: { required: true, askName: false, statement: '' } },
  { id: 'review', name: 'Review copy', icon: 'eye', hint: 'An unfinished copy for feedback, deleted afterwards.', license: 'arr', level: 'confidential', permissions: P('no', 'no', 'no', 'no', 'no', ''), texts: ['review'], accept: { required: false } },
  { id: 'open', name: 'Free to use, with credit', icon: 'globe', hint: 'CC BY 4.0: anybody may use, change and publish it.', license: 'cc-by-4.0', level: 'public', permissions: P('yes', 'yes', 'yes', 'yes', '', 'yes'), texts: ['third', 'warranty'], accept: { required: false } },
];
