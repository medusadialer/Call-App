import smtplib
import time
import os
import json
import re
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from typing import List, Dict, Optional
from email.utils import formataddr
import base64


sender_name = "GmailTeam"
html_template="campaign.html"
subject="New sign in notification"
delay = 30

class RotatingSMTPSender:
    """
    SMTP email sender that rotates through multiple accounts loaded from txt file.
    Uses HTML templates with variable substitution.
    Supports recipients.txt with one email per line.
    DELETES sent recipients from recipients.txt after successful delivery.
    """
    
    def __init__(self, smtp_file: str = "smtp_accounts.txt", recipients_file: str = "recipients.txt"):
        """Load SMTP accounts and recipients from txt files"""
        self.smtp_file = smtp_file
        self.recipients_file = recipients_file
        self.smtp_configs = self._load_smtp_accounts(smtp_file)
        self.recipients = self._load_recipients(recipients_file)
        self.current_index = 0
        self.servers = {}
        print(f"[+] Loaded {len(self.smtp_configs)} SMTP accounts from {smtp_file}")
        print(f"[+] Loaded {len(self.recipients)} recipients from {recipients_file}")

    def _load_smtp_accounts(self, smtp_file: str) -> List[Dict[str, str]]:
        """Parse smtp_accounts.txt (JSON objects, one per line)"""
        configs = []
        if not os.path.exists(smtp_file):
            print(f"[!] Create {smtp_file} with SMTP accounts first!")
            print('Example line: {"server": "smtp.gmail.com", "port": "587", "username": "user@gmail.com", "password": "pass"}')
            return []
        
        with open(smtp_file, 'r', encoding='utf-8') as f:
            for line_num, line in enumerate(f, 1):
                line = line.strip()
                if not line or line.startswith('#'):  # Skip empty/comments
                    continue
                try:
                    config = json.loads(line)
                    required = ['server', 'port', 'username', 'password']
                    if all(k in config for k in required):
                        configs.append(config)
                    else:
                        print(f"[!] Line {line_num}: missing required keys")
                except json.JSONDecodeError:
                    print(f"[!] Line {line_num}: invalid JSON")
        
        if not configs:
            print("[!] No valid accounts found. Check your smtp_accounts.txt")
        return configs

    def _load_recipients(self, recipients_file: str) -> List[str]:
        """Load recipients from txt file (one email per line)"""
        recipients = []
        if not os.path.exists(recipients_file):
            print(f"[!] Create {recipients_file} with one email address per line!")
            print("Example recipients.txt:")
            print("alice@target.com")
            print("bob@company.com")
            print("admin@test.org")
            return []
        
        with open(recipients_file, 'r', encoding='utf-8') as f:
            for line_num, line in enumerate(f, 1):
                email = line.strip()
                if email and not email.startswith('#'):  # Skip empty lines and comments
                    # Basic email validation
                    if re.match(r"[^@]+@[^@]+\.[^@]+", email):
                        recipients.append(email)
                    else:
                        print(f"[!] Line {line_num}: invalid email format: {email}")
        
        if not recipients:
            print("[!] No valid recipients found. Check your recipients.txt")
        return recipients

    def _delete_recipient(self, recipient_email: str):
        """Delete specific recipient from recipients.txt"""
        if not os.path.exists(self.recipients_file):
            return
        
        lines = []
        deleted = False
        
        with open(self.recipients_file, 'r', encoding='utf-8') as f:
            for line in f:
                email = line.strip()
                if email == recipient_email:
                    deleted = True
                   # print(f"[+] DELETED recipient from file: {recipient_email}")
                    continue
                lines.append(line)
        
        # Rewrite file without deleted recipient
        with open(self.recipients_file, 'w', encoding='utf-8') as f:
            f.write(''.join(lines))
        
        if deleted:
            # Remove from current recipients list
            if recipient_email in self.recipients:
                self.recipients.remove(recipient_email)
           # print(f"[+] Remaining recipients: {len(self.recipients)}")

    def reload_recipients(self, recipients_file: Optional[str] = None):
        """Reload recipients from file (live updates)"""
        recipients_file = recipients_file or "recipients.txt"
        old_count = len(self.recipients)
        self.recipients = self._load_recipient(recipients_file)
        print(f"[+] Reloaded recipients: {old_count} -> {len(self.recipients)}")

    def reload_accounts(self, smtp_file: Optional[str] = None):
        """Reload accounts from file (live updates)"""
        smtp_file = smtp_file or "smtp_accounts.txt"
        self.smtp_file = smtp_file
        old_count = len(self.smtp_configs)
        self.smtp_configs = self._load_smtp_accounts(smtp_file)
        self.current_index = 0
        print(f"[+] Reloaded: {old_count} -> {len(self.smtp_configs)} accounts")

    def load_html_template(self, template_path: str) -> str:
        """Load HTML email template"""
        if not os.path.exists(template_path):
            raise FileNotFoundError(f"HTML template missing: {template_path}")
        with open(template_path, 'r', encoding='utf-8') as f:
            content = f.read()
        #print(f"[+] Loaded template: {template_path} ({len(content)} chars)")
        return content

    def _get_next_config(self) -> Optional[Dict[str, str]]:
        """Get next SMTP config (round-robin)"""
        if not self.smtp_configs:
            return None
        config = self.smtp_configs[self.current_index]
        self.current_index = (self.current_index + 1) % len(self.smtp_configs)
        return config

    def _create_server(self, config: Dict[str, str]) -> smtplib.SMTP:
        """Create fresh SMTP connection"""
        print(f"[+] Creating new connection to {config['server']}:{config['port']} as {config['username']}")
        try:
            server = smtplib.SMTP(config['server'], int(config['port']))
            server.starttls()
            server.login(config['username'], config['password'])
            return server
        except Exception as e:
            print(f"[-] Failed to create connection: {e}")
            raise

    def _get_server(self, config: Dict[str, str]) -> smtplib.SMTP:
        """Get server with proper connection restart logic"""
        key = f"{config['server']}:{config['port']}:{config['username']}"

        # Always check if connection exists and is valid
        if key in self.servers:
            try:
                # Test connection with simple command
                self.servers[key].noop()
            except:
                print(f"[!] Existing connection dead for {config['username']}, recreating...")
                try:
                    self.servers[key].quit()
                except:
                    pass
                del self.servers[key]

        if key not in self.servers:
            self.servers[key] = self._create_server(config)

        return self.servers[key]

    def _html_to_plain(self, html: str) -> str:
        """Strip HTML tags for plain text fallback"""
        text = re.sub(r'<[^>]+>', '', html)
        text = re.sub(r'&nbsp;', ' ', text)
        text = re.sub(r'\s+', ' ', text).strip()
        return text[:1000] + "..." if len(text) > 1000 else text

    def send_email(self, to_email: str, subject: str, html_template: str,
                template_vars: Optional[Dict] = None,
                delay: int = 2) -> bool:

        config = self._get_next_config()
        if not config:
            print("[-] No SMTP accounts available!")
            return False

        server = None
        try:
            server = self._get_server(config)

            # Always use authenticated username as sender
            sender_email = config["username"]

            # Load template
            html_body = self.load_html_template(html_template)

            # Replace template variables
            if template_vars:
                for key, value in template_vars.items():
                    html_body = html_body.replace(f"{{{{ {key} }}}}", str(value))

            msg = MIMEMultipart("alternative")
            msg["Subject"] = subject

            # IMPORTANT: ensure FROM matches authenticated user
            msg["From"] = formataddr((sender_name, sender_email))
            msg["To"] = to_email
            msg["Reply-To"] = sender_email

            html_part = MIMEText(html_body, "html", "utf-8")
            msg.attach(html_part)

            # Send using authenticated sender
            server.sendmail(sender_email, [to_email], msg.as_string())

            print(f"✅ [{self.current_index-1:2d}] {sender_email} -> {to_email}")
            
            # CRITICAL: Delete RECIPIENT from file AFTER successful send
            self._delete_recipient(to_email)
            
            time.sleep(delay)
            return True

        except smtplib.SMTPResponseException as e:
            print(f"❌ [{self.current_index-1:2d}] SMTP ERROR {config['username']}: {e.smtp_code} {e.smtp_error}")

        except Exception as e:
            print(f"❌ [{self.current_index-1:2d}] {config['username']} FAILED: {e}")

        finally:
            # Always cleanup failed connection
            if server:
                try:
                    server.quit()
                except:
                    pass
            key = f"{config['server']}:{config['port']}:{config['username']}"
            if key in self.servers:
                del self.servers[key]

        return False

    def send_bulk_from_file(self, html_template: str, subject: str, 
                            delay: int = 2, max_retries: int = 3) -> int:
        """
        Bulk send to ALL recipients from recipients.txt file
        DELETES each recipient after successful delivery
        """
        
        if not self.recipients:
            print("[-] No recipients loaded!")
            return 0
        
        success = 0
        total = len(self.recipients)
        print(f"[*] Starting bulk campaign from recipients.txt: {total} targets")
        
        for i, email in enumerate(self.recipients[:]):  # Copy list to avoid modification during iteration
            # Simple personalization from email (before @)
            name = email.split('@')[0].title() 
            base64_email = base64.b64encode(email.encode()).decode()
            template_vars = {
                "target_name": name,
                "base64_email": base64_email,
                "email": email,
                "verify_url": f"https://secure-login.com/verify?user={name.lower()}"
            }
            
            print(f"\n[*] {i+1}/{total}: {email}")
            
            for attempt in range(max_retries):
                if self.send_email(email, subject, html_template, template_vars, delay=delay):
                    success += 1
                    break
                print(f"    [!] Retry {attempt+1}/{max_retries}")
                time.sleep(2 ** attempt)
        
        print(f"\n🎉 CAMPAIGN COMPLETE: {success}/{total} delivered")
        print(f"[+] Recipients remaining in file: {len(self.recipients)}")
        return success

    def send_bulk(self, recipients: List[Dict[str, any]], html_template: str,
                  subject: str, max_retries: int = 3) -> int:
        """Original bulk method (unchanged for backward compatibility)"""
        if not recipients:
            print("[-] No recipients")
            return 0
        
        success = 0
        total = len(recipients)
        print(f"[*] Starting bulk campaign: {total} targets")
        
        for i, target in enumerate(recipients):
            email = target["email"]
            vars = {k: v for k, v in target.items() if k != "email"}
            print(f"\n[*] {i+1}/{total}: {email}")
            
            for attempt in range(max_retries):
                if self.send_email(email, subject, html_template, vars):
                    success += 1
                    break
                print(f"    [!] Retry {attempt+1}/{max_retries}")
                time.sleep(2 ** attempt)
        
        print(f"\n🎉 CAMPAIGN COMPLETE: {success}/{total} delivered")
        return success

    def stats(self):
        """Show current status"""
        print(f"SMTP Accounts: {len(self.smtp_configs)}")
        print(f"Recipients: {len(self.recipients)}")
        print(f"Active connections: {len(self.servers)}")
        print(f"Next SMTP account: #{self.current_index}")

    def close_all(self):
        """Close all SMTP connections"""
        for server in self.servers.values():
            try:
                server.quit()
            except:
                pass
        self.servers.clear()
        print("[+] All connections closed")

# ========================================
# EXAMPLE USAGE
# ========================================
if __name__ == "__main__":
    # Initialize (auto-loads smtp_accounts.txt AND recipients.txt)
    sender = RotatingSMTPSender()

    # BULK CAMPAIGN FROM FILE (NEW PRIMARY METHOD)
    print("\n=== BULK CAMPAIGN FROM recipients.txt ===")
    sent_count = sender.send_bulk_from_file(
        html_template,
        subject,
        delay
    )
    
    # Cleanup
    sender.close_all()