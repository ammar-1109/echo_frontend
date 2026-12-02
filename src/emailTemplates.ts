import type { Template } from "./model";

const css = `body { margin: 0; background: #f4f5f7; }
.card { max-width: 560px; margin: 24px auto; padding: 32px; background: #ffffff; border: 1px solid #e3e5ea; border-radius: 8px; font-family: Arial, sans-serif; color: #20232b; }
.eyebrow { color: #c92543; font-size: 12px; font-weight: bold; }
h1 { font-size: 24px; line-height: 1.3; margin: 16px 0; }
p { font-size: 15px; line-height: 1.7; }
.note { padding: 16px; background: #f4f5f7; border-left: 3px solid #c92543; }`;

export const prebuiltTemplates: Template[] = [
  {
    id: "e0800000-0000-4000-8000-000000000001",
    name: "Simple introduction",
    subject: "A quick introduction, {{first_name}}",
    body: "Hi {{first_name}},\n\nI wanted to introduce our team and learn more about what you are working on. Would a short conversation next week be useful?\n\nBest regards",
    format: "html",
    html: '<div class="card"><p class="eyebrow">LET’S CONNECT</p><h1>A quick introduction</h1><p>Hi {{first_name}},</p><p>I wanted to introduce our team and learn more about what you are working on.</p><p>Would a short conversation next week be useful?</p><p>Best regards</p></div>',
    css,
  },
  {
    id: "e0800000-0000-4000-8000-000000000002",
    name: "Friendly follow-up",
    subject: "Following up, {{first_name}}",
    body: "Hi {{first_name}},\n\nJust following up on my earlier message. If this is relevant, I would be happy to share more details.\n\nWould you like me to send them over?\n\nBest regards",
    format: "html",
    html: '<div class="card"><p class="eyebrow">FOLLOWING UP</p><h1>Keeping the conversation open</h1><p>Hi {{first_name}},</p><p>Just following up on my earlier message. If this is relevant, I would be happy to share more details.</p><p class="note">Would you like me to send them over?</p><p>Best regards</p></div>',
    css,
  },
  {
    id: "e0800000-0000-4000-8000-000000000003",
    name: "Meeting invitation",
    subject: "Time for a short conversation?",
    body: "Hi {{first_name}},\n\nWould you be available for a short conversation next week? We can discuss your priorities and see whether it makes sense to work together.\n\nReply with a time that suits you.\n\nBest regards",
    format: "html",
    html: '<div class="card"><p class="eyebrow">AN INVITATION</p><h1>Let’s find a time to talk</h1><p>Hi {{first_name}},</p><p>Would you be available for a short conversation next week? We can discuss your priorities and see whether it makes sense to work together.</p><p class="note">Reply with a time that suits you.</p><p>Best regards</p></div>',
    css,
  },
];
