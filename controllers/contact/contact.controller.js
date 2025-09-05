import { contactFormSchema } from '../../validators/contact.validator.js';
// import { sendEmail } from '../../utils/sendEmail.js';

export const handleContactForm = async (req, res) => {
  try {
    const { error, value } = contactFormSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    const {
      firstName,
      lastName,
      email,
      phone,
      company,
      inquiry,
      message,
    } = value;

    const subject = `New Contact from ${firstName} ${lastName} - ${inquiry}`;
    const html = `
      <h3>Contact Form Submission</h3>
      <p><strong>Name:</strong> ${firstName} ${lastName}</p>
      <p><strong>Email:</strong> ${email}</p>
      <p><strong>Phone:</strong> ${phone}</p>
      <p><strong>Company:</strong> ${company}</p>
      <p><strong>Inquiry:</strong> ${inquiry}</p>
      <p><strong>Message:</strong><br>${message}</p>
    `;

    // await sendEmail('dev.cloudgenz.growth91@gmail.com', subject, html); 

    res.status(200).json({ message: 'Message sent successfully.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error. Could not send email.' });
  }
};
