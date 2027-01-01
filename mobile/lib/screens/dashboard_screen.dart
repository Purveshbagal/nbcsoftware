import "package:flutter/material.dart";

import "../app_theme.dart";
import "../services/api_client.dart";
import "../services/session_store.dart";
import "payment_ledger_screen.dart";

class DashboardScreen extends StatefulWidget {
  /// Reloads the figures when it fires, e.g. after an admin decision.
  final Listenable? refreshOn;
  final ApiClient apiClient;
  final Session session;

  const DashboardScreen({
    super.key,
    required this.apiClient,
    required this.session,
    this.refreshOn,
  });

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardStats {
  final int availableDoctors;
  final int pendingPayments;
  final int approvedPayments;
  final int rejectedPayments;
  final num spentAmount;
  final int spentCount;
  final num owedAmount;
  final int owedCount;
  final num totalBudget;
  final num budgetSpent;
  final num budgetAvailable;

  const _DashboardStats({
    required this.availableDoctors,
    required this.pendingPayments,
    required this.approvedPayments,
    required this.rejectedPayments,
    required this.spentAmount,
    required this.spentCount,
    required this.owedAmount,
    required this.owedCount,
    required this.totalBudget,
    required this.budgetSpent,
    required this.budgetAvailable,
  });
}

class _DashboardScreenState extends State<DashboardScreen> {
  late Future<_DashboardStats> _future;

  @override
  void initState() {
    super.initState();
    _future = _load();
    widget.refreshOn?.addListener(_refresh);
  }

  @override
  void dispose() {
    widget.refreshOn?.removeListener(_refresh);
    super.dispose();
  }

  Future<_DashboardStats> _load() async {
    final doctors = await widget.apiClient.fetchApprovedRegistrations();
    final payments = await widget.apiClient.fetchPayments();
    final spent = payments.where((p) => p.handedOverToDoctor);
    final owed = payments.where((p) => p.owedToDoctor);

    // This is the administrator-assigned payment-request limit. It is
    // deliberately separate from the payment history totals below.
    num totalBudget = 0;
    num budgetSpent = 0;
    num budgetAvailable = 0;

    try {
      final budgetData = await widget.apiClient.fetchBudgetAnalytics();
      // A field user receives their own budget at the top level. The users
      // collection is the admin-only response, retained as a safe fallback.
      final users = budgetData['users'] as List<dynamic>? ?? const [];
      final userBudget = users.isNotEmpty
          ? Map<String, dynamic>.from(users.first as Map)
          : budgetData;
      totalBudget = _asNumber(userBudget['totalLimit']);
      budgetSpent = _asNumber(userBudget['spentAmount']);
      budgetAvailable = _asNumber(userBudget['availableAmount']);
    } catch (e) {
      // If budget fetch fails, use defaults (0)
      print('Error fetching budget: $e');
    }

    return _DashboardStats(
      availableDoctors: doctors.length,
      pendingPayments: payments.where((p) => p.status == "pending").length,
      approvedPayments: payments.where((p) => p.status == "approved").length,
      rejectedPayments: payments.where((p) => p.status == "rejected").length,
      spentAmount: spent.fold<num>(0, (sum, p) => sum + p.payableAmount),
      spentCount: spent.length,
      owedAmount: owed.fold<num>(0, (sum, p) => sum + p.payableAmount),
      owedCount: owed.length,
      totalBudget: totalBudget,
      budgetSpent: budgetSpent,
      budgetAvailable: budgetAvailable,
    );
  }

  num _asNumber(Object? value) =>
      value is num ? value : num.tryParse('$value') ?? 0;

  Future<void> _refresh() async {
    final next = _load();
    setState(() {
      _future = next;
    });
    try {
      await next;
    } catch (_) {
      // The FutureBuilder renders the failure and retry action.
    }
  }

  Future<void> _openLedger(LedgerKind kind) async {
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) =>
            PaymentLedgerScreen(apiClient: widget.apiClient, kind: kind),
      ),
    );
    if (mounted) _refresh();
  }

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(20),
        children: [
          Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: AppTheme.navy,
              borderRadius: BorderRadius.circular(22),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Row(
                  children: [
                    Icon(
                      Icons.wb_sunny_outlined,
                      color: AppTheme.mint,
                      size: 18,
                    ),
                    SizedBox(width: 8),
                    Flexible(
                      child: Text(
                        "YOUR FIELD WORKSPACE",
                        style: TextStyle(
                          color: AppTheme.mint,
                          fontSize: 10,
                          letterSpacing: 1.5,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 18),
                Text(
                  "Welcome, ${widget.session.name}",
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 21,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 10),
                const Text(
                  "A little clarity for a productive day. Track your doctors and payments here.",
                  style: TextStyle(color: Color(0xFFCBDDE7), height: 1.6),
                ),
              ],
            ),
          ),
          const SizedBox(height: 28),
          Text("Your activity", style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 6),
          Text(
            "Pull down to refresh your latest updates.",
            style: TextStyle(color: AppTheme.muted, fontSize: 12),
          ),
          const SizedBox(height: 18),
          FutureBuilder<_DashboardStats>(
            future: _future,
            builder: (context, snapshot) {
              if (snapshot.connectionState != ConnectionState.done) {
                return const Padding(
                  padding: EdgeInsets.symmetric(vertical: 32),
                  child: Center(child: CircularProgressIndicator()),
                );
              }
              if (snapshot.hasError) {
                return Padding(
                  padding: const EdgeInsets.symmetric(vertical: 32),
                  child: Column(
                    children: [
                      const Icon(Icons.cloud_off_outlined, size: 32),
                      const SizedBox(height: 12),
                      const Text("Unable to load your activity."),
                      const SizedBox(height: 8),
                      const Text("Check your connection and try again."),
                      const SizedBox(height: 16),
                      OutlinedButton.icon(
                        onPressed: _refresh,
                        icon: const Icon(Icons.refresh),
                        label: const Text("Try again"),
                      ),
                    ],
                  ),
                );
              }

              final stats = snapshot.data!;
              final narrow = MediaQuery.textScalerOf(context).scale(14) > 20;

              // Budget limit cards
              final budgetPercentage = stats.totalBudget > 0
                  ? (stats.budgetSpent / stats.totalBudget * 100)
                  : 0.0;
              final hasLimit = stats.totalBudget > 0;

              final budgetCards = [
                _BudgetCard(
                  label: "Total Limit",
                  amount: stats.totalBudget,
                  icon: Icons.account_balance_wallet_outlined,
                  text: hasLimit ? null : "Not set",
                  colors: const [Color(0xFF1E4FD8), Color(0xFF2F7BEA)], // Blue
                ),
                _BudgetCard(
                  label: "Spent Budget",
                  amount: stats.budgetSpent,
                  icon: Icons.trending_up,
                  // Orange, turning red once the limit is nearly used up.
                  colors: budgetPercentage >= 90
                      ? const [Color(0xFF9F1239), Color(0xFFDC2647)]
                      : const [Color(0xFFB4410B), Color(0xFFD9590F)],
                  percentage: hasLimit ? budgetPercentage : null,
                ),
                _BudgetCard(
                  label: "Remaining Budget",
                  amount: stats.budgetAvailable,
                  icon: Icons.savings_outlined,
                  text: hasLimit ? null : "No limit",
                  colors: const [Color(0xFF0B6B4B), Color(0xFF12875D)], // Green
                ),
              ];

              final paymentCards = [
                _MoneyCard(
                  label: "Total Spend",
                  amount: stats.spentAmount,
                  detail: "${stats.spentCount} given to doctors",
                  icon: Icons.payments_outlined,
                  color: const Color(0xFF6D28D9), // Violet
                  onTap: () => _openLedger(LedgerKind.paid),
                ),
                _MoneyCard(
                  label: "Pending Payments",
                  amount: stats.owedAmount,
                  detail: "${stats.owedCount} still to give",
                  icon: Icons.hourglass_top,
                  color: const Color(0xFFBE185D), // Pink
                  onTap: () => _openLedger(LedgerKind.pending),
                ),
              ];
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    "Budget limit",
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 12),
                  LayoutBuilder(
                    builder: (context, constraints) =>
                        constraints.maxWidth < 500 || narrow
                        ? Column(
                            children: [
                              budgetCards[0],
                              const SizedBox(height: 12),
                              budgetCards[1],
                              const SizedBox(height: 12),
                              budgetCards[2],
                            ],
                          )
                        : IntrinsicHeight(
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Expanded(child: budgetCards[0]),
                                const SizedBox(width: 12),
                                Expanded(child: budgetCards[1]),
                                const SizedBox(width: 12),
                                Expanded(child: budgetCards[2]),
                              ],
                            ),
                          ),
                  ),
                  const SizedBox(height: 24),
                  Text(
                    "Payments",
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 12),
                  LayoutBuilder(
                    builder: (context, constraints) =>
                        constraints.maxWidth < 280 || narrow
                        ? Column(
                            children: [
                              paymentCards[0],
                              const SizedBox(height: 12),
                              paymentCards[1],
                            ],
                          )
                        : IntrinsicHeight(
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Expanded(child: paymentCards[0]),
                                const SizedBox(width: 12),
                                Expanded(child: paymentCards[1]),
                              ],
                            ),
                          ),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    "Activity Summary",
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 12),
                  GridView(
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: 2,
                      mainAxisSpacing: 12,
                      crossAxisSpacing: 12,
                      // Tall enough on narrow phones and with larger text.
                      mainAxisExtent:
                          88 + MediaQuery.textScalerOf(context).scale(60),
                    ),
                    children: [
                      _StatCard(
                        label: "Available Doctors",
                        value: stats.availableDoctors,
                        icon: Icons.medical_services_outlined,
                        color: const Color(0xFF1976D2), // Blue
                      ),
                      _StatCard(
                        label: "Pending Requests",
                        value: stats.pendingPayments,
                        icon: Icons.hourglass_empty_outlined,
                        color: const Color(0xFFF57C00), // Orange
                      ),
                      _StatCard(
                        label: "Approved Requests",
                        value: stats.approvedPayments,
                        icon: Icons.verified_outlined,
                        color: const Color(0xFF388E3C), // Green
                      ),
                      _StatCard(
                        label: "Rejected Requests",
                        value: stats.rejectedPayments,
                        icon: Icons.cancel_outlined,
                        color: const Color(0xFFBE3144), // Red
                      ),
                    ],
                  ),
                ],
              );
            },
          ),
        ],
      ),
    );
  }
}

class _StatCard extends StatelessWidget {
  final String label;
  final int value;
  final IconData icon;
  final Color color;

  const _StatCard({
    required this.label,
    required this.value,
    required this.icon,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      color: AppTheme.tint(color),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: color.withValues(alpha: 0.3)),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.16),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(icon, size: 22, color: AppTheme.tone(color)),
            ),
            Text(
              "$value",
              style: Theme.of(
                context,
              ).textTheme.headlineMedium?.copyWith(color: AppTheme.tone(color)),
            ),
            Text(label, style: Theme.of(context).textTheme.bodySmall),
          ],
        ),
      ),
    );
  }
}

/// One figure of the payment limit, on its own colour.
class _BudgetCard extends StatelessWidget {
  final String label;
  final num amount;

  /// Shown instead of [amount], e.g. when no limit has been set.
  final String? text;
  final IconData icon;
  final List<Color> colors;
  final double? percentage;

  const _BudgetCard({
    required this.label,
    required this.amount,
    this.text,
    required this.icon,
    required this.colors,
    this.percentage,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final used = percentage;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: colors,
        ),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.2),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(icon, size: 20, color: Colors.white),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  label,
                  style: theme.textTheme.titleSmall?.copyWith(
                    color: Colors.white,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            text ?? formatRupees(amount),
            style: theme.textTheme.headlineSmall?.copyWith(color: Colors.white),
          ),
          if (used != null) ...[
            const SizedBox(height: 10),
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: LinearProgressIndicator(
                value: (used / 100).clamp(0.0, 1.0),
                backgroundColor: Colors.white.withValues(alpha: 0.3),
                valueColor: const AlwaysStoppedAnimation<Color>(Colors.white),
                minHeight: 6,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              "${used.toStringAsFixed(1)}% used",
              style: theme.textTheme.bodySmall?.copyWith(
                color: Colors.white,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// A rupee total that opens its payment history when tapped.
class _MoneyCard extends StatelessWidget {
  final String label;
  final num amount;
  final String detail;
  final IconData icon;
  final Color color;
  final VoidCallback onTap;

  const _MoneyCard({
    required this.label,
    required this.amount,
    required this.detail,
    required this.icon,
    required this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      color: AppTheme.tint(color),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: color.withValues(alpha: 0.3)),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(6),
                    decoration: BoxDecoration(
                      color: color.withValues(alpha: 0.16),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Icon(icon, size: 18, color: AppTheme.tone(color)),
                  ),
                  const Spacer(),
                  Icon(
                    Icons.chevron_right,
                    size: 18,
                    color: theme.colorScheme.outline,
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                formatRupees(amount),
                style: theme.textTheme.titleMedium?.copyWith(
                  fontSize: 18,
                  fontWeight: FontWeight.w700,
                  color: AppTheme.tone(color),
                ),
              ),
              const SizedBox(height: 4),
              Text(
                label,
                style: theme.textTheme.titleSmall?.copyWith(fontSize: 12),
              ),
              const SizedBox(height: 2),
              Text(
                detail,
                style: theme.textTheme.bodySmall?.copyWith(fontSize: 10),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
