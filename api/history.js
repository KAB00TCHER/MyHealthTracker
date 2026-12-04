import {
  authenticate,
  method,
  decryptJson
} from "./_lib/auth.js";

function shiftDate(dateString, days) {
  const date = new Date(`${dateString}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString();
}

export default async function handler(req, res) {
  if (!method(req, res, "GET")) return;

  const auth = await authenticate(req, res);
  if (!auth) return;

  try {
    const from = String(req.query.from || "2000-01-01");
    const to = String(req.query.to || "2100-01-01");

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(to) ||
      from > to
    ) {
      return res.status(400).json({
        ok: false,
        error: "INVALID_DATE_RANGE"
      });
    }

    const logFrom = shiftDate(from, -1);
    const logTo = shiftDate(to, 2);

    const [
      entriesResult,
      eventsResult,
      medicationsResult,
      logsResult
    ] = await Promise.all([
      auth.supabase
        .from("daily_entries")
        .select("id,entry_date,answers_encrypted,updated_at")
        .eq("telegram_id", auth.targetId)
        .gte("entry_date", from)
        .lte("entry_date", to)
        .order("entry_date", { ascending: false })
        .limit(180),

      auth.supabase
        .from("state_events")
        .select("id,event_type,value,note_encrypted,occurred_at")
        .eq("telegram_id", auth.targetId)
        .gte("occurred_at", `${from}T00:00:00.000Z`)
        .lte("occurred_at", `${to}T23:59:59.999Z`)
        .order("occurred_at", { ascending: false })
        .limit(500),

      auth.supabase
        .from("medications")
        .select("id,details_encrypted,timezone")
        .eq("telegram_id", auth.targetId),

      auth.supabase
        .from("medication_logs")
        .select(
          "id,medication_id,scheduled_for,status,acted_at,dosage_snapshot"
        )
        .eq("telegram_id", auth.targetId)
        .gte("scheduled_for", logFrom)
        .lte("scheduled_for", logTo)
        .order("scheduled_for", { ascending: true })
        .limit(1000)
    ]);

    if (entriesResult.error) throw entriesResult.error;
    if (eventsResult.error) throw eventsResult.error;
    if (medicationsResult.error) throw medicationsResult.error;
    if (logsResult.error) throw logsResult.error;

    const entries = (entriesResult.data || []).map(e => ({
      id: e.id,
      entry_date: e.entry_date,
      answers: decryptJson(e.answers_encrypted),
      updated_at: e.updated_at
    }));

    const events = (eventsResult.data || []).map(e => ({
      id: e.id,
      event_type: e.event_type,
      value: e.value,
      note: e.note_encrypted
        ? decryptJson(e.note_encrypted)
        : "",
      occurred_at: e.occurred_at
    }));

    // Карточки препаратов нужны только для названия и часового пояса.
    // Текущую дозировку здесь намеренно не используем.
    const medicationMap = new Map(
      (medicationsResult.data || []).map(m => {
        const details = decryptJson(m.details_encrypted);

        return [
          m.id,
          {
            name: details.name || "Неизвестный препарат",
            timezone: m.timezone || "Europe/Moscow"
          }
        ];
      })
    );

    const medicationLogs = (logsResult.data || []).map(log => {
      const medication = medicationMap.get(log.medication_id);

      return {
        id: log.id,
        medication_id: log.medication_id,
        scheduled_for: log.scheduled_for,
        status: log.status,
        acted_at: log.acted_at,
        medication_name:
          medication?.name || "Неизвестный препарат",
        timezone:
          medication?.timezone || "Europe/Moscow",
        dosage: log.dosage_snapshot
          ? decryptJson(log.dosage_snapshot)
          : ""
      };
    });

    return res.status(200).json({
      ok: true,
      entries,
      events,
      medicationLogs
    });

  } catch (error) {
    console.error("History API:", error.message);

    return res.status(500).json({
      ok: false,
      error: "DATABASE_OR_ENCRYPTION_ERROR"
    });
  }
}