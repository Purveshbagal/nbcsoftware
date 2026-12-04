import "dart:async";

import "package:flutter/material.dart";

import "app_theme.dart";
import "config.dart";
import "screens/home_shell.dart";
import "screens/login_screen.dart";
import "services/api_client.dart";
import "services/chat_notification_service.dart";
import "services/location_tracker.dart";
import "services/session_store.dart";
import "widgets/permission_prompt.dart";

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const NbcLabsApp());
}

final navigatorKey = GlobalKey<NavigatorState>();
final messengerKey = GlobalKey<ScaffoldMessengerState>();

class NbcLabsApp extends StatelessWidget {
  const NbcLabsApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: "NBC Racer",
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      navigatorKey: navigatorKey,
      scaffoldMessengerKey: messengerKey,
      scrollBehavior: const _SmoothScrollBehavior(),
      builder: (context, child) => _TabletFrame(child: child ?? const SizedBox.shrink()),
      home: const _Bootstrap(),
    );
  }
}

/// The screens are designed for phones. On a wide tablet (mostly landscape)
/// stretching them edge to edge leaves lines of text and buttons absurdly
/// long, so the app is shown as a centred column of readable width instead.
class _TabletFrame extends StatelessWidget {
  static const maxWidth = 900.0;
  final Widget child;
  const _TabletFrame({required this.child});

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    if (media.size.width <= maxWidth + 48) return child;

    final sideGap = (media.size.width - maxWidth) / 2;
    return ColoredBox(
      color: const Color(0xFFE3E9EF),
      child: Center(
        child: Container(
          width: maxWidth,
          decoration: const BoxDecoration(
            border: Border.symmetric(vertical: BorderSide(color: AppTheme.border)),
          ),
          child: MediaQuery(
            // Everything inside sees the frame, not the whole screen.
            data: media.copyWith(
              size: Size(maxWidth, media.size.height),
              padding: media.padding.copyWith(
                left: (media.padding.left - sideGap).clamp(0, double.infinity),
                right: (media.padding.right - sideGap).clamp(0, double.infinity),
              ),
              viewPadding: media.viewPadding.copyWith(
                left: (media.viewPadding.left - sideGap).clamp(0, double.infinity),
                right: (media.viewPadding.right - sideGap).clamp(0, double.infinity),
              ),
            ),
            child: ClipRect(child: child),
          ),
        ),
      ),
    );
  }
}

class _SmoothScrollBehavior extends MaterialScrollBehavior {
  const _SmoothScrollBehavior();

  @override
  ScrollPhysics getScrollPhysics(BuildContext context) => const ClampingScrollPhysics(parent: AlwaysScrollableScrollPhysics());
}

enum _Stage { loading, login, home }

/// Decides the first screen: sign-in or the app, with the permission popup on
/// top on first launch. Also owns sign-out, so a revoked login from anywhere
/// lands here.
class _Bootstrap extends StatefulWidget {
  const _Bootstrap();

  @override
  State<_Bootstrap> createState() => _BootstrapState();
}

class _BootstrapState extends State<_Bootstrap> {
  _Stage _stage = _Stage.loading;
  Session? _session;

  @override
  void initState() {
    super.initState();
    ApiClient.instance.onUnauthorized = (message) {
      if (_session == null) return;
      _signOut(
        message: message == "Unauthorized"
            ? "You have been signed out because the server rejected your session. Sign in again, or contact your administrator."
            : "You have been signed out: $message",
      );
    };
    _start();
  }

  Future<void> _start() async {
    final onboarded = await SessionStore.instance.isOnboarded();
    final session = await SessionStore.instance.load();
    if (session != null) {
      ApiClient.instance.token = session.token;
      LocationTracker.instance.token = session.token;
    }
    setState(() {
      _session = session;
      _stage = session == null ? _Stage.login : _Stage.home;
    });
    if (!onboarded) {
      WidgetsBinding.instance.addPostFrameCallback((_) async {
        final context = navigatorKey.currentContext;
        if (context == null) return;
        await showPermissionPrompt(context);
        await SessionStore.instance.setOnboarded();
        if (session != null) await _startChatNotifications(session);
      });
    } else if (session != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _startChatNotifications(session));
    }
  }

  Future<void> _onSignedIn(Session session) async {
    await SessionStore.instance.save(session);
    ApiClient.instance.token = session.token;
    LocationTracker.instance.token = session.token;
    setState(() {
      _session = session;
      _stage = _Stage.home;
    });
    unawaited(_startChatNotifications(session));
  }

  Future<void> _startChatNotifications(Session session) async {
    try {
      await ChatNotificationService.instance.start(session, apiBaseUrl);
    } catch (error) {
      messengerKey.currentState?.showSnackBar(
        SnackBar(content: Text("Chat notifications could not start: $error")),
      );
    }
  }

  Future<void> _signOut({String? message}) async {
    await ChatNotificationService.instance.stop();
    await LocationTracker.instance.clear();
    await SessionStore.instance.clear();
    ApiClient.instance.token = null;
    LocationTracker.instance.token = null;
    ApiClient.instance.clearCache();
    navigatorKey.currentState?.popUntil((route) => route.isFirst);
    setState(() {
      _session = null;
      _stage = _Stage.login;
    });
    if (message != null) {
      messengerKey.currentState?.showSnackBar(SnackBar(content: Text(message)));
    }
  }

  @override
  Widget build(BuildContext context) {
    switch (_stage) {
      case _Stage.loading:
        return const Scaffold(body: Center(child: CircularProgressIndicator()));
      case _Stage.login:
        return LoginScreen(onSignedIn: _onSignedIn);
      case _Stage.home:
        return HomeShell(session: _session!, onSignOut: () => _signOut());
    }
  }
}
