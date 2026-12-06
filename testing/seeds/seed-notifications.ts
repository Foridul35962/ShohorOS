import Notifications from "../../server/src/models/Notification.model.js";
import { NOTIFICATION_TYPES } from "../../server/src/constant/notification.types.js";
import { type SeedScale, oid, upsertMany, seedLog, hoursFromNow } from "./common.js";
import type { UserRegistry, SeedUser } from "./seed-users.js";

export interface NotificationSeed {
    /** email -> notification ids (about 1/3 already read). */
    byUser: Record<string, string[]>;
    perUser: number;
}

export async function seedNotifications(scale: SeedScale, reg: UserRegistry): Promise<NotificationSeed> {
    const types = (["ISSUE_APPROVED", "PROJECT_STARTED", "PROJECT_PROGRESS_UPDATED", "AUCTION_STARTED", "INSPECTION_ASSIGNED", "INSPECTION_REPORT_SUBMITTED", "PROJECT_COMPLETED"] as const)
        .map((k) => NOTIFICATION_TYPES[k]);
    const models = ["Issue", "Project", "Auction"] as const;

    const recipients: SeedUser[] = [
        ...reg.citizens, ...reg.contractors, ...reg.staff.inProgress, ...reg.staff.lifecycle,
        ...reg.inspectors.inspection.slice(0, scale.lanes), ...reg.inspectors.lifecycle,
        ...reg.moderators, ...Object.values(reg.officers), ...reg.admins,
    ];
    const docs: any[] = [];
    const byUser: Record<string, string[]> = {};
    const sender = oid("user:admin1");

    for (const r of recipients) {
        const local = r.email.split("@")[0]!;
        byUser[r.email] = [];
        for (let i = 0; i < scale.notifications; i++) {
            const _id = oid(`notification:${local}:${i}`);
            docs.push({
                _id, recipient: oid(`user:${local}`), sender, type: types[i % types.length],
                title: `K6 notification ${i + 1}`, message: `Seeded notification ${i + 1} for ${local}`,
                relatedId: oid(`issue:read${(i % 50) + 1}`), relatedModel: models[i % models.length],
                isReaded: i % 3 === 0, createdAt: hoursFromNow(-i), updatedAt: hoursFromNow(-i),
            });
            byUser[r.email]!.push(String(_id));
        }
    }
    await upsertMany(Notifications, docs);
    seedLog(`notifications: ${docs.length} across ${recipients.length} users`);
    return { byUser, perUser: scale.notifications };
}
