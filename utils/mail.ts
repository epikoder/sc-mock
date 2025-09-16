import { createTransport } from "nodemailer";

const transporter = createTransport({
  host: process.env.SMTP_SERVER,
  port: parseInt(process.env.SMTP_PORT ?? "587"),
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASSWORD,
  },
});

export default transporter;
