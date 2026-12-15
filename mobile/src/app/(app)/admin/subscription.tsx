import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveAdminSubscription } from '@/features/school/live/LiveSchoolScreens';
import { SubscriptionDesk, SubscriptionPhone } from '@/features/school/subscription/SubscriptionViews';

/** Settings › Subscription & Billing (`/(school-admin)/subscription`): plan, learner capacity, usage, invoices and billing settings. */
export default function AdminSubscriptionScreen() {
  return <AdminRoute desk={SubscriptionDesk} phone={SubscriptionPhone} live={LiveAdminSubscription} title="Subscription & Billing" subtitle="Your plan, learner capacity, usage, invoices and payments" />;
}
