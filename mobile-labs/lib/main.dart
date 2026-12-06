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
      builder: (context, child) => _TabletScale(child: child ?? const SizedBox.shrink()),
      home: const _Bootstrap(),
    );
  }
}

/// Tablets show exactly the same layout as phones, just bigger.
///
/// The screens are designed for phone widths (360–480 dp). On a tablet the
/// whole app is laid out at a phone-like width and then scaled up to fill
/// the screen, so text, icons, cards and buttons grow in proportion instead
/// of staying phone-sized and stretching across a wide screen.
class _TabletScale extends StatelessWidget {
  /// Width (dp) the layout is designed around. Larger = less enlargement.
  static const designWidth = 600.0;
  /// At most this much bigger than on a phone: a gentle step up, not a zoom.
  /// (1.6 made everything far too large on 10" tablets.)
  static const maxScale = 1.2;
  final Widget child;
  const _TabletScale({required this.child});

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    final shortest = media.size.shortestSide;
    // Phones (shortest side under 600 dp) are untouched.
    if (shortest < 600) return child;

    final scale = (shortest / designWidth).clamp(1.0, maxScale);
    final logical = media.size / scale;
    return FittedBox(
      fit: BoxFit.fill,
      alignment: Alignment.topLeft,
      child: SizedBox(
        width: logical.width,
        height: logical.height,
        child: MediaQuery(
          data: media.copyWith(
            size: logical,
            devicePixelRatio: media.devicePixelRatio * scale,
            padding: media.padding / scale,
            viewPadding: media.viewPadding / scale,
            viewInsets: media.viewInsets / scale,
            systemGestureInsets: media.systemGestureInsets / scale,
          ),
          child: child,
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
