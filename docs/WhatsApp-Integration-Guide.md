# WhatsApp Integration Guide

How to send prescriptions from Clinic Central to patients on WhatsApp, step by step.

Meta's menus change from time to time. The steps were checked against Meta's documentation on
1 January 2027. Anything that could not be confirmed there is marked **Check**.

**Contents**

1. [What it does](#1-what-it-does)
2. [What you need](#2-what-you-need)
3. [Part A: try it with Meta's free test number](#3-part-a-try-it-with-metas-free-test-number)
4. [Part B: go live with patients](#4-part-b-go-live-with-patients)
5. [Daily use](#5-daily-use)
6. [Status meanings](#6-status-meanings)
7. [Problems and fixes](#7-problems-and-fixes)
8. [Access token: safety and renewal](#8-access-token-safety-and-renewal)
9. [Privacy and consent](#9-privacy-and-consent)
10. [Costs and limits](#10-costs-and-limits)
11. [Switching it off](#11-switching-it-off)
12. [Checklists](#12-checklists)
13. [Meta's own documentation](#13-metas-own-documentation)

---

## 1. What it does

When the doctor saves a new prescription, the app makes a letterhead PDF and, 10 seconds later, sends it
on WhatsApp. During those 10 seconds it can be cancelled.

There are two modes:

| Mode | Who receives it | What it needs |
|---|---|---|
| **Test phone** | Only your own phone, whichever patient you choose | Meta's free test number |
| **Patients** | The patient's own number | A real number, an approved message template and a payment method |

Start with the test phone. The feature is off until you switch it on.

Appointment messages are separate. They open WhatsApp for you to press Send, and need none of this setup.

## 2. What you need

**For testing (Part A)**

- A Facebook account to register as a Meta developer
- Your own phone with WhatsApp
- Clinic Central with the clinic's name and phone filled in under **Settings**

**For patients (Part B), also**

- A mobile number that is **not in use on WhatsApp** and can receive an SMS or call. A spare SIM is simplest.
  Do not use the clinic's current WhatsApp number: it would have to be deleted from WhatsApp first.
- A payment method for Meta
- Each patient's agreement to receive messages on WhatsApp

Four values are easy to mix up:

| Value | What it is | Goes into Clinic Central? |
|---|---|---|
| Phone number | The number people see, such as +91 98765 43210 | Only your own, as **Test phone** |
| **Phone number ID** | Meta's long internal number for the sending phone | Yes |
| WhatsApp / Messaging account ID | Meta's number for the whole account | No |
| **Access token** | A long secret text that works like a password | Yes |

---

## 3. Part A: try it with Meta's free test number

### Step 1. Create the Meta app

1. Register as a developer at [developers.facebook.com](https://developers.facebook.com/) and log in.
2. Open [developers.facebook.com/apps](https://developers.facebook.com/apps) and press **Create App**.
3. Enter an app name, such as *Smile Clinic Prescriptions*, and your e-mail. Press **Next**.
4. Choose **Connect with customers through WhatsApp**. Press **Next**.
5. Choose your business portfolio or create one. Continue to the overview and press **Create app**.
6. On the **Quickstart** page, press **Start using the API**. This opens **API Setup**.
7. If asked, press **Create a WhatsApp Business account**.

> **Choose INR if Meta asks for a currency.** It is fixed when the account is created. For businesses billed
> in India, Meta says it stops delivering messages from eligible accounts that are not in INR from 1 January 2027.

### Step 2. Collect the values

On the **API Setup** page:

1. Under **From**, choose the test number.
2. Copy its **phone number ID**.
3. Press **Generate access token** and copy the token. This one is temporary and stops working within hours,
   which is fine for a first test.

### Step 3. Connect your phone

1. Under **To**, add your own WhatsApp number. Follow Meta's instructions to verify it.
2. Press **Send message**. A message from the test number should arrive on your phone.
3. **Reply to it on your phone** with any text, such as "Hi".

The reply matters. Meta delivers test prescriptions only within **24 hours of your last message** to the
test number. To test on another day, send it a message again first.

### Step 4. Set up Clinic Central

1. Open **Settings**. Fill in the clinic name and phone, and press **Save Settings**.
   The placeholder name *My Dental Clinic* is not accepted.
2. Scroll to **Send prescriptions on WhatsApp** and enter:

   | Field | Value |
   |---|---|
   | Sending | On |
   | Send new prescriptions when saved | On |
   | Send to | **Test phone** |
   | Phone number ID | From step 2 |
   | Access token | From step 2 |
   | Test phone | Your own number |
   | Meta API version | Leave as it is |

3. Press **Save**. A blue notice should say *Test mode: every prescription goes to the test phone, never to a patient.*
   A yellow notice lists anything still missing.
4. Press **Check connection**. It should show the test number. This sends nothing.

If the app says the token *is kept until you close the app*, see [section 8](#8-access-token-safety-and-renewal).

### Step 5. Send a test prescription

1. Create a **made-up patient** with a complete mobile number. Do not use a real patient's details for testing.
2. Tick **Patient agrees to receive prescriptions on WhatsApp**.
3. Open the patient's **Prescriptions** tab, press **New prescription** and add a medicine.
4. Check that **Send on WhatsApp after saving (test phone)** is ticked, and press **Save**.
5. Wait for the 10 seconds to pass. The status changes from *Queued* to *Accepted*, and the PDF arrives on your phone.

Also try:

- **Cancel sending** during the 10 seconds: nothing should arrive.
- Saving with the internet off: the message waits, then goes out after you reconnect.
- Opening the PDF on your phone to check the letterhead, medicines and advice.

---

## 4. Part B: go live with patients

Do these in order. Template approval is the step most likely to stop you, so submit it before spending
money on anything else.

### Step 1. Submit the message template

Messages to patients must use a template that Meta has approved.

1. In Clinic Central, open **Settings → Send prescriptions on WhatsApp** and choose **Patients**.
   The template text appears with a copy button. Do not press **Save** yet.
2. Open WhatsApp Manager → **Account tools** → **Message templates** and create a template:

   | Field | Value |
   |---|---|
   | Category | **Utility** |
   | Name | `prescription_ready` (lowercase letters, numbers and underscores only) |
   | Language | English |
   | Header | Media → **Document** |
   | Body | The text copied from Clinic Central |
   | Footer and buttons | None |

   The body must be exactly this:

   ```text
   Hello {{1}}, your prescription from {{2}} dated {{3}} is attached. For any questions, please call the clinic at {{4}}. Replies to this number are not monitored.
   ```

3. Add samples. Use a made-up prescription PDF, never a real patient's:

   | Variable | Meaning | Sample |
   |---|---|---|
   | `{{1}}` | Patient name | Asha Rao |
   | `{{2}}` | Clinic name | Smile Clinic |
   | `{{3}}` | Prescription date | 01 Jan 2027 |
   | `{{4}}` | Clinic phone | 080 1234 5678 |

4. Press **Submit**. Meta says review takes up to 24 hours. The template can be used once it shows **Active**;
   *Active - Quality pending* is fine.

**Keep the four variables, their order and the document header.** The app always sends exactly these, and Meta
refuses the message if the template differs. You may change the words around them.

**If it is rejected,** read the reason in WhatsApp Manager. You can edit it and submit again, or appeal. Meta
restricts some medical content, so do not build your routine around WhatsApp until the template is approved.

### Step 2. Add your real number

1. In **API Setup** or WhatsApp Manager, add the new number and a display name, such as the clinic's name.
2. Verify it with the code Meta sends by SMS or call.
3. Note its **phone number ID**. It is different from the test number's.

**Check:** if the new number is in a different WhatsApp account from the template, create the template there too.
Templates belong to one account.

### Step 3. Create a longer-lasting access token

The temporary token stops within hours. Create one for a *system user* instead:

1. Open [Business Settings](https://business.facebook.com/settings/) → **System users** → **Add**.
   Enter a name, such as *clinic-central*, and a role.
2. Select the system user and press **Assign assets**:
   - your **app**, with **Manage app**
   - your **WhatsApp account**, with **Manage WhatsApp Business accounts** under full control
   - your **Messaging account**, if it is listed separately
3. Press **Generate token** and choose your app.
4. Choose the longest expiry offered, and **write the expiry date in your calendar**.
5. Select these permissions:
   - `business_management`
   - `whatsapp_business_management`
   - `whatsapp_business_messaging`
6. Copy the token. Treat it like a password.

### Step 4. Register the number

A verified number must also be *registered* once before it can send. Clinic Central does this for you. You need a
6-digit PIN, which becomes the number's two-step verification PIN. If the number already has a PIN, use that one.

1. In **Settings → Send prescriptions on WhatsApp**, leave **Sending** off and choose **Patients**.
2. Enter the **real** number's phone number ID (step 2) and the token (step 3). Press **Save**.
3. Press **Register number…** and check that the window shows the right phone number.
4. Enter the PIN twice and press **Register**.
5. **Write the PIN down and keep it safe.** The app does not store it.
6. Press **Check connection**. The status at Meta should be **CONNECTED**.

Meta allows 10 attempts per number in 72 hours. You need this again only if Meta asks for it, for example after
the number's display name changes.

### Step 5. Add a payment method

Add one for your WhatsApp account in Meta's [Billing Hub](https://business.facebook.com/latest/billing_hub/),
and confirm that the currency is **INR**.

**Check:** look in the App Dashboard for anything Meta still requires, such as publishing the app or verifying
the business. The documentation does not clearly say whether a single clinic needs these.

### Step 6. Switch Clinic Central to patients

1. In **Settings → Send prescriptions on WhatsApp**, enter:

   | Field | Value |
   |---|---|
   | Sending | On |
   | Send to | **Patients** |
   | Phone number ID and Access token | Already saved in step 4 |
   | Approved template name | `prescription_ready` |
   | Template language code | `en` for English, `en_US` for English (US). It must match the template exactly |

2. Press **Save**, then confirm **Send to patients**.
3. Press **Check connection**. It should show your **real** number, not the test number.

### Step 7. Start small

1. Make the first "patient" yourself: a record with your own number and consent ticked. Send a prescription and
   check that it arrives.
2. For a week, use it with a few patients who have agreed, and **ask each one whether it arrived**. The app
   cannot confirm delivery.
3. Keep printing prescriptions. WhatsApp is an extra copy, not a replacement.

---

## 5. Daily use

**Record consent once per patient.** Edit the patient and tick **Patient agrees to receive prescriptions on
WhatsApp**. Check the phone number with the patient at the same time.

| To do this | Do this |
|---|---|
| Send a new prescription | Save it with **Send on WhatsApp after saving** ticked |
| Save without sending | Untick that box before saving |
| Stop a message | Press **Cancel sending** within 10 seconds |
| Send a saved prescription | Press the WhatsApp button on its row |
| Send it again | Press the same button and confirm. The patient may get a second copy |
| Send a corrected prescription | Edit it, tick the box and save |

- Editing a prescription never sends it unless you tick the box. If the old version was still waiting, it is cancelled.
- A `*` after the status means the prescription was edited after it was sent, so the patient has the older version.
- Replies to the sending number are not shown in the app. The message tells patients to call the clinic.
- The diagnosis is left out of the WhatsApp copy. The signature line is blank, as on the printout.
- The app must be open to send. Messages left waiting go out the next time it is opened, within 24 hours.

## 6. Status meanings

Point at a status to see the details.

| Status | Meaning | What to do |
|---|---|---|
| **Queued** | Waiting for the 10 seconds, the internet or a valid token | Usually nothing |
| **Sending** | Being sent now | Wait |
| **Accepted** | WhatsApp took the message. **Delivery is not confirmed** | Ask the patient if it matters |
| **Failed** | Not sent | Read the reason, fix it and send again |
| **Unknown** | The connection dropped while sending, so it may have gone out | Ask the patient before sending again |
| **Cancelled** | Not sent: cancelled by you, by an edit, by a settings change or by restoring a backup | Send again if needed |

*(test)* after a status means it went to the test phone.

## 7. Problems and fixes

### The WhatsApp button or tick box is unavailable

Point at the button, or read the text beside the tick box.

| Reason shown | Fix |
|---|---|
| Missing in Settings: … | Fill in the listed items under **Settings** |
| The patient has not agreed to WhatsApp | Edit the patient and tick the consent box, once they have agreed |
| *(no button at all)* | Switch **Sending** on in Settings |

### Messages and error numbers

| Message or Meta error | Cause | Fix |
|---|---|---|
| *… is not a complete mobile number* | Digits missing or mistyped | Correct the patient's phone number |
| *Could not reach WhatsApp* | No internet | Reconnect. The app retries for 24 hours |
| *Not sent within 24 hours* | Offline or without a valid token for a day | Fix the cause and send again |
| 0 or 190 | Token expired or wrong | Save a new token. Waiting messages then go out |
| 3, 10 or 200 | The token lacks permissions | Redo [Part B, step 3](#step-3-create-a-longer-lasting-access-token) |
| 131030 | Phone is not on the test recipient list | Add and verify it in **API Setup** |
| 131047 | Over 24 hours since your phone wrote to the test number | Send any message to the test number, then send again |
| 131026 | The number cannot receive it, and may not be on WhatsApp | Check the number with the patient |
| 131042 | Payment problem | Check the Billing Hub |
| 132000 or 132012 | The template does not match what the app sends | Compare it with [Part B, step 1](#step-1-submit-the-message-template) |
| 132001 | Wrong template name or language, or not approved yet | Compare both with WhatsApp Manager |
| 132015 or 132016 | Meta paused or disabled the template | See the reason in WhatsApp Manager |
| 133005 | Wrong two-step PIN | Enter the number's existing PIN, or change it in WhatsApp Manager → **Account tools** → **Phone numbers** |
| 133006 | The number is not verified | Finish [Part B, step 2](#step-2-add-your-real-number) |
| 133010 | The number is not registered | Do [Part B, step 4](#step-4-register-the-number) |
| 133016 | Too many registration attempts | Wait up to 72 hours |
| 4, 80007, 130429 or 131056 | Too many messages in a short time | Wait. The app retries by itself |

### It says Accepted, but nothing arrived

Meta can accept a message and still fail to deliver it, and the app is not told. Check, in this order:

1. Is the phone number correct, and is it on WhatsApp?
2. In test mode, did that phone write to the test number in the last 24 hours?
3. In patient mode, is the template still active, is the number **Connected**, and is billing in order and in INR?

## 8. Access token: safety and renewal

Anyone with the token can send messages in the clinic's name, at the clinic's cost.

- Do not send it by e-mail or chat, and do not put it in a file in the project folder.
- Clinic Central encrypts it with the computer's password store (KWallet, GNOME Keyring or Windows). It is not in
  the database or in backups.
- **On Linux without a password store,** the token is kept only until the app closes. Set up KWallet or GNOME
  Keyring, or enter the token after each start.

**To renew it:** generate a new token for the same system user ([Part B, step 3](#step-3-create-a-longer-lasting-access-token)),
paste it into **Access token** and press **Save**. Do this before the old one expires.

**If it may have leaked:** in Business Settings → **System users**, select the user and press **Revoke tokens**.
This cancels all of that user's tokens. Then create a new one.

**After moving to another computer or a factory reset:** enter the token again.

## 9. Privacy and consent

- Ask before ticking the consent box. Meta requires agreement that names the business. You could say:

  > "May Smile Clinic send your prescriptions to this number on WhatsApp? WhatsApp is run by Meta, and the
  > prescription will pass through its systems."

- To withdraw consent, untick the box. Nothing more is sent, but earlier messages stay on the patient's phone.
- The PDF contains the patient's name, age, gender, phone, allergies, medicines, advice and next visit.
- Meta keeps uploaded files for up to 30 days.
- Family members may share a phone. Confirm that the patient is happy with the number on record.
- Meta's policy does not allow health information to be sent where local rules prohibit it. Check the rules that
  apply to your clinic, and whether pharmacies accept an unsigned PDF, with your medical council or an adviser.
- An exact copy of every PDF is kept in the app's data folder with the patient's files.

## 10. Costs and limits

- Meta charges per **delivered** message. Third-party sites gave about ₹0.115 plus GST per utility message in India.
  At that rate, 500 prescriptions a month cost about ₹68 including 18% GST. **Check** the current rate with Meta.
- There is no monthly fee for connecting directly.
- A new business can message **250 different people in 24 hours**. Verifying the business is one way to raise this.
- New business portfolios can register up to 2 numbers.

## 11. Switching it off

| To do this | Do this |
|---|---|
| Stop all WhatsApp prescriptions | Turn **Sending** off and press **Save**. Waiting messages are cancelled |
| Send only when asked | Turn **Send new prescriptions when saved** off and press **Save** |
| Return to testing | Choose **Test phone**, enter the **test number's** ID and token, and press **Save** |
| Stop completely | Turn **Sending** off, save, press **Remove token**, and revoke the token at Meta |

## 12. Checklists

**Ready to test**

- [ ] Clinic name and phone saved
- [ ] Your phone added and verified in API Setup
- [ ] You replied to the test number in the last 24 hours
- [ ] **Check connection** shows the test number
- [ ] Test prescription arrived and looks right

**Ready for patients**

- [ ] Template active, with the same four variables and a document header
- [ ] Real number verified, registered and **Connected**
- [ ] Two-step PIN stored safely
- [ ] Payment method added, currency INR
- [ ] System user token saved, expiry date in the calendar
- [ ] **Check connection** shows the real number
- [ ] Prescription sent to your own number in patient mode arrived
- [ ] Staff know to ask for consent and confirm the phone number

## 13. Meta's own documentation

- [Get started](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started)
- [Access tokens](https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens)
- [Phone numbers](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/phone-numbers) and [registration](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/registration)
- [Templates](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview) and [template review](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-review)
- [Pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)
- [Messaging limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits)
- [Error codes](https://developers.facebook.com/documentation/business-messaging/whatsapp/support/error-codes)
- [Getting consent](https://developers.facebook.com/documentation/business-messaging/whatsapp/getting-opt-in) and the [WhatsApp Business policy](https://whatsappbusiness.com/policy/)
