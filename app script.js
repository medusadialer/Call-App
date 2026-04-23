  var sheet = SpreadsheetApp.getActiveSheet();
  var range = sheet.getDataRange();
  var data = range.getValues();
  var SENDER_NAME = ""; //SENDER NAME GOES HERE
  var BEEHIIV_URL = ""; //BEEHIIV URL GOES HERE
  var SENDER_EMAIL = Session.getActiveUser().getEmail();

function scanAndSendEmails() {


  // Stop if the sheet is empty
  if (data.length === 0) {
    Logger.log("Sheet is empty.");
    return;
  }

  // Column mapping
  // A = Email
  // B = Status
  // C = Sent At
  // D = Error
  // E = Encoded Email
  var EMAIL_COL = 1;
  var STATUS_COL = 2;
  var SENT_AT_COL = 3;
  var ERROR_COL = 4;
  var ENCODED_COL = 5;

  // Regex to find only Gmail addresses anywhere in the sheet
  var emailRegex = /[A-Za-z0-9._%+-]+@gmail\.com/gi;

  // Store unique Gmail addresses found in the sheet
  var seenEmails = {};
  var extractedEmails = [];

  // Scan every cell in the sheet and extract Gmail addresses
  for (var i = 0; i < data.length; i++) {
    for (var j = 0; j < data[i].length; j++) {
      var cellValue = data[i][j];

      if (!cellValue) continue;

      var text = cellValue.toString();
      var matches = text.match(emailRegex);

      if (matches) {
        for (var k = 0; k < matches.length; k++) {
          var email = matches[k].trim().toLowerCase();

          if (!seenEmails[email] && isValidEmail(email)) {
            seenEmails[email] = true;
            extractedEmails.push(email);
          }
        }
      }
    }
  }

  // Stop if no Gmail addresses were found
  if (extractedEmails.length === 0) {
    Logger.log("No Gmail addresses found in sheet.");
    return;
  }

  // Clear columns A:E before writing the clean output table
  sheet.getRange(1, 1, sheet.getMaxRows(), 5).clearContent();

  // Write table headers
  sheet.getRange(1, EMAIL_COL).setValue("Email");
  sheet.getRange(1, STATUS_COL).setValue("Status");
  sheet.getRange(1, SENT_AT_COL).setValue("Sent At");
  sheet.getRange(1, ERROR_COL).setValue("Error");
  sheet.getRange(1, ENCODED_COL).setValue("Encoded Email");

  // Write unique Gmail addresses into column A starting from row 2
  var outputEmails = [];
  for (var m = 0; m < extractedEmails.length; m++) {
    outputEmails.push([extractedEmails[m]]);
  }
  sheet.getRange(2, EMAIL_COL, outputEmails.length, 1).setValues(outputEmails);

  var sentCount = 0;
  var skippedCount = 0;
  var errorCount = 0;

  // Read the cleaned table for sending
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    Logger.log("No rows to send.");
    return;
  }

  var sendData = sheet.getRange(2, 1, lastRow - 1, 5).getValues();

  for (var n = 0; n < sendData.length; n++) {
    var row = sendData[n];
    var rowNumber = n + 2;

    var email = row[EMAIL_COL - 1];
    var status = row[STATUS_COL - 1];

    // Skip blank rows
    if (!email) {
      sheet.getRange(rowNumber, STATUS_COL).setValue("FAILED");
      sheet.getRange(rowNumber, ERROR_COL).setValue("Missing email");
      skippedCount++;
      continue;
    }

    email = email.toString().trim().toLowerCase();

    // Skip rows already marked as SENT
    if (status && status.toString().trim().toUpperCase() === "SENT") {
      skippedCount++;
      continue;
    }

    // Only allow valid Gmail addresses
    if (!isValidEmail(email) || !email.endsWith("@gmail.com")) {
      sheet.getRange(rowNumber, STATUS_COL).setValue("FAILED");
      sheet.getRange(rowNumber, ERROR_COL).setValue("Only @gmail.com addresses are allowed");
      errorCount++;
      continue;
    }

    try {
      // Encode the email and make it URL-safe
      var emailB64 = Utilities.base64Encode(email);
      var emailB64UrlSafe = toUrlSafeBase64(emailB64);

      // Build the custom access link
      var customLink = buildCustomLink(emailB64UrlSafe);

      // Email subject
      var subject = "You’ve been given access to a file";

      // Plain text email body
      var plainText =
        "Hello " + email + ",\n\n" +
        "You’ve been given access to a file.\n\n" +
        "Access it here: " + customLink;

      // HTML email body
      var htmlLetter =`<div dir="ltr">
  <table
    style="
      font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
      font-size: 13px;
      border-collapse: collapse;
      width: 1120px;
      text-align: center;
    "
  >
    <tbody>
      <tr>
        <td style="padding: 24px 0 16px;">
          <table
            style="
              border-collapse: collapse;
              font-family: Roboto, Arial, Helvetica, sans-serif;
              width: 700px;
              margin: auto;
              max-width: 700px;
              min-width: 280px;
              text-align: left;
            "
          >
            <tbody>
              <tr>
                <td style="padding: 0;">
                  <table
                    style="
                      width: 700px;
                      border: 1px solid rgb(218, 220, 224);
                      border-radius: 8px;
                      table-layout: fixed;
                    "
                  >
                    <tbody>
                      <tr>
                        <td dir="ltr" style="padding: 31.275px;">
                          <div
                            style="
                              margin-bottom: 32px;
                              font-family: 'Google Sans', Roboto, Arial, Helvetica, sans-serif;
                              font-size: 28px;
                              line-height: 36px;
                              color: rgb(60, 64, 67);
                            "
                          >
                            `+ SENDER_NAME +` shared a spreadsheet
                          </div>

                          <table
                            style="
                              border-collapse: collapse;
                              font-size: 16px;
                              line-height: 24px;
                              color: rgb(32, 33, 36);
                              letter-spacing: 0.1px;
                              table-layout: fixed;
                              width: 632.65px;
                            "
                          >
                            <tbody>
                              <tr>
                                <td style="padding: 0; vertical-align: top; width: 50px;">
                                  <div
                                    style="
                                      width: 50px;
                                      height: 50px;
                                      border-radius: 50%;
                                      background: #ff8c00;
                                      color: #ffffff;
                                      font-family: Arial, Helvetica, sans-serif;
                                      font-size: 19px;
                                      font-weight: 500;
                                      line-height: 50px;
                                      text-align: center;
                                      display: block;
                                    "
                                  >
                                    L
                                  </div>
                                </td>

                                <td style="padding: 0 0 0 12px; vertical-align: top;">
                                  <div style="padding-top: 12px;">`+
                                  SENDER_NAME + `
                                    
                                    (<a
                                      href=""
                                      rel="noreferrer noopener"
                                      target="_blank"
                                      style="color: inherit; text-decoration: none;"
                                      >` + SENDER_EMAIL +`</a
                                    >)
                                    has invited you to <b>view</b> the following spreadsheet:
                                  </div>
                                  <div style="margin-top: 24px; color: rgb(95, 99, 104);"></div>
                                </td>
                              </tr>
                            </tbody>
                          </table>

                          <table style="table-layout: fixed; width: 632.65px;">
                            <tbody>
                              <tr style="min-height: 28px;"></tr>
                              <tr>
                                <td style="padding: 0;">
                                  <a
                                    href="${customLink}"
                                    rel="noreferrer noopener"
                                    target="_blank"
                                    style="
                                      color: rgb(60, 64, 67);
                                      display: inline-block;
                                      max-width: 100%;
                                      text-decoration: none;
                                      vertical-align: top;
                                      border: 1px solid rgb(218, 220, 224);
                                      border-radius: 16px;
                                    "
                                  >
                                    <div style="line-height: 18px; padding: 6px 12px;">
                                      <span
                                        style="
                                          display: inline-block;
                                          vertical-align: middle;
                                          min-width: 26px;
                                          width: 26px;
                                        "
                                      >
                                        <img
                                          src="https://ssl.gstatic.com/docs/doclist/images/mediatype/icon_2_excel_x64.png"
                                          width="18"
                                          height="18"
                                          class="gmail-CToWUd"
                                          style="vertical-align: top;"
                                        />
                                      </span>
                                      <span
                                        style="
                                          font-size: 14px;
                                          line-height: 18px;
                                          font-family: 'Google Sans', Roboto, Arial, Helvetica, sans-serif;
                                          letter-spacing: 0.2px;
                                          vertical-align: middle;
                                        "
                                      >
                                        f7k29d.xlsx
                                      </span>
                                    </div>
                                  </a>
                                </td>
                              </tr>
                            </tbody>
                          </table>

                          <table style="border-collapse: collapse;">
                            <tbody>
                              <tr style="min-height: 32px;">
                                <td></td>
                              </tr>
                            </tbody>
                          </table>

                          <div>
                            <a
                              href="${customLink}"
                              rel="noreferrer noopener"
                              target="_blank"
                              style="
                                color: rgb(255, 255, 255);
                                padding: 0 24px;
                                font-size: 14px;
                                line-height: 36px;
                                font-family: 'Google Sans', Roboto, Arial, Helvetica, sans-serif;
                                border: none;
                                border-radius: 18px;
                                display: inline-block;
                                letter-spacing: 0.25px;
                                min-height: 36px;
                                text-align: center;
                                text-decoration: none;
                                background-color: rgb(11, 87, 208);
                              "
                            >
                              Open
                            </a>
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  <table style="border-collapse: collapse; width: 700px;">
                    <tbody>
                      <tr>
                        <td style="padding: 24px 31.5px;">
                          <table dir="ltr" style="border-collapse: collapse; width: 637px;">
                            <tbody>
                              <tr>
                                <td
                                  style="
                                    padding: 0;
                                    color: rgb(95, 99, 104);
                                    width: 521px;
                                    font-size: 12px;
                                    line-height: 16px;
                                    min-height: 40px;
                                    letter-spacing: 0.3px;
                                  "
                                >
                                  <div>
                                    Does this item look suspicious?
                                    <a
                                      href="${customLink}"
                                      rel="noreferrer noopener"
                                      target="_blank"
                                      style="color: rgb(11, 87, 208);"
                                      >Block sender</a
                                    >
                                  </div>
                                  <br />
                                  Google LLC, 1600 Amphitheatre Parkway, Mountain View, CA
                                  94043, USA
                                  <br />
                                  You have received this email because
                                  <a
                                    href="mailto:karen.teusch@huntingtony.org"
                                    rel="noreferrer noopener"
                                    target="_blank"
                                    style="color: inherit; text-decoration: none;"
                                    >karen.teusch@huntingtony.org</a
                                  >
                                  shared a spreadsheet with you from Google Sheets.
                                </td>

                                <td style="padding: 0 0 0 20px; min-width: 96px;">
                                  <a
                                    href="https://workspace.google.com/"
                                    rel="noreferrer noopener"
                                    target="_blank"
                                    style="text-decoration: none;"
                                  >
                                    <img
                                      src="https://www.gstatic.com/docs/documents/share/images/googleworkspace_logo_192x80.png"
                                      width="96"
                                      height="40"
                                      alt="Google"
                                      class="gmail-CToWUd"
                                      style="font-size: 16px; color: rgb(95, 99, 104);"
                                    />
                                  </a>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </td>
              </tr>
            </tbody>
          </table>
        </td>
      </tr>
    </tbody>
  </table>
</div>`;

      // Send email with both plain text and HTML
      GmailApp.sendEmail(email, subject, plainText, {
        htmlBody: htmlLetter,
        name: SENDER_NAME
      });

      // Mark successful send
      sheet.getRange(rowNumber, STATUS_COL).setValue("SENT");
      sheet.getRange(rowNumber, SENT_AT_COL).setValue(new Date());
      sheet.getRange(rowNumber, ERROR_COL).setValue("");
      sheet.getRange(rowNumber, ENCODED_COL).setValue(emailB64UrlSafe);

      sentCount++;

    } catch (err) {
      // Mark failed send
      sheet.getRange(rowNumber, STATUS_COL).setValue("FAILED");
      sheet.getRange(rowNumber, ERROR_COL).setValue(err.message || String(err));
      errorCount++;
    }
  }

  Logger.log(
    "Done. Found Gmails: " + extractedEmails.length +
    ", Sent: " + sentCount +
    ", Skipped: " + skippedCount +
    ", Errors: " + errorCount
  );
}

// Builds the custom link using the encoded email
function buildCustomLink(emailB64UrlSafe) {
  return BEEHIIV_URL + "#" + emailB64UrlSafe;
}

// Checks if the email has a valid general format
function isValidEmail(email) {
  var re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email);
}

// Converts regular Base64 into URL-safe Base64
function toUrlSafeBase64(base64) {
  return base64
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

// Escapes HTML special characters
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}