interface AuthUserRecord {
  id?: string;
  email?: string | null;
  email_confirmed_at?: string | null;
  raw_user_meta_data?: Record<string, unknown> | null;
}

interface DatabaseWebhookPayload {
  type?: "INSERT" | "UPDATE" | "DELETE" | string;
  table?: string;
  schema?: string;
  record?: AuthUserRecord | null;
  old_record?: AuthUserRecord | null;
}

const RESEND_API_URL = "https://api.resend.com/emails";
const RESEND_FROM = "VigilAMC <noreply@vigilamc.com>";
const RESEND_WELCOME_TEMPLATE_ID = "97bab5d5-fba5-466e-8f81-2e92640c8d45";

const JSON_HEADERS = {
  "Content-Type": "application/json",
};

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ error: "Method not allowed. Expected POST." }),
      { status: 405, headers: JSON_HEADERS },
    );
  }

  let payload: DatabaseWebhookPayload;
  try {
    payload = (await req.json()) as DatabaseWebhookPayload;
  } catch {
    return new Response(
      JSON.stringify({ error: "Invalid JSON payload." }),
      { status: 400, headers: JSON_HEADERS },
    );
  }

  const { type, record, old_record } = payload ?? {};

  const isFirstConfirmationUpdate =
    type === "UPDATE" &&
    !old_record?.email_confirmed_at &&
    Boolean(record?.email_confirmed_at);

  const isAutoConfirmedInsert =
    type === "INSERT" && Boolean(record?.email_confirmed_at);

  if (!isFirstConfirmationUpdate && !isAutoConfirmedInsert) {
    return new Response(
      JSON.stringify({
        skipped: true,
        reason: "User email was not newly confirmed.",
      }),
      { status: 200, headers: JSON_HEADERS },
    );
  }

  const recipientEmail =
    typeof record?.email === "string" ? record.email.trim().toLowerCase() : "";

  if (!recipientEmail) {
    return new Response(
      JSON.stringify({
        skipped: true,
        reason: "Confirmed user record does not contain a valid email.",
      }),
      { status: 200, headers: JSON_HEADERS },
    );
  }

  const resendApiKey = Deno.env.get("RESEND_API_KEY")?.trim();
  if (!resendApiKey) {
    console.error("[send-welcome-email] Missing RESEND_API_KEY secret.");
    return new Response(
      JSON.stringify({ error: "RESEND_API_KEY is not configured." }),
      { status: 500, headers: JSON_HEADERS },
    );
  }

  try {
    const resendResponse = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: RESEND_FROM,
        to: [recipientEmail],
        template: {
          id: RESEND_WELCOME_TEMPLATE_ID,
        },
      }),
    });

    const responseText = await resendResponse.text();
    let responseData: Record<string, unknown> | null = null;
    try {
      responseData = responseText
        ? (JSON.parse(responseText) as Record<string, unknown>)
        : null;
    } catch {
      responseData = { raw: responseText };
    }

    if (!resendResponse.ok) {
      console.error("[send-welcome-email] Resend API error:", {
        status: resendResponse.status,
        recipient: recipientEmail,
        body: responseData,
      });
      return new Response(
        JSON.stringify({
          error: "Failed to send welcome email via Resend.",
          status: resendResponse.status,
          details: responseData,
        }),
        { status: resendResponse.status, headers: JSON_HEADERS },
      );
    }

    console.log("[send-welcome-email] Welcome email sent:", {
      userId: record?.id ?? null,
      to: recipientEmail,
      resendId: responseData?.id ?? null,
      triggerType: type,
    });

    return new Response(
      JSON.stringify({
        sent: true,
        to: recipientEmail,
        id: responseData?.id ?? null,
      }),
      { status: 200, headers: JSON_HEADERS },
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected error calling Resend.";
    console.error("[send-welcome-email] Fetch exception:", message);
    return new Response(
      JSON.stringify({ error: message }),
      { status: 502, headers: JSON_HEADERS },
    );
  }
});
