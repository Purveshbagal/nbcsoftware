import "dart:async";

import "package:flutter/material.dart";

import "app_theme.dart";
import "config.dart";
import "screens/home_shell.dart";
import "screens/login_screen.dart";
import "services/api_client.dart";
import "services/app_settings.dart";
import "services/chat_notification_service.dart";
import "services/location_tracker.dart";
import "services/session_store.dart";
import "widgets/permission_prompt.dart";

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Presentation slides are large pictures: keep more of them decoded so
  // swiping back and forth does not decode them again (default is 100 MB).
  PaintingBinding.instance.imageCache.maximumSizeBytes = 256 << 20;
  // Theme, sizes and font from More → Settings, before the first frame.
  await AppSettings.instance.load();
  runApp(const NbcLabsApp());
}

final navigatorKey = GlobalKey<NavigatorState>();
final messengerKey = GlobalKey<ScaffoldMessengerState>();

/// Follows More → Settings (theme, font, sizes) and the phone's dark mode.
class NbcLabsApp extends StatefulWidget {
  const NbcLabsApp({super.key});

  @override
  State<NbcLabsApp> createState() => _NbcLabsAppState();
}

class _NbcLabsAppState extends State<NbcLabsApp> with WidgetsBindingObserver {
  final _settings = AppSettings.instance;
  Brightness? _builtFor;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _settings.addListener(_changed);
  }

  @override
  void dispose() {
    _settings.removeListener(_changed);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  /// The phone switched between light and dark (matters for "System").
  @override
  void didChangePlatformBrightness() => _changed();

  void _changed() {
    if (!mounted) return;
    setState(() {});
    // Screens read AppTheme's colours directly, so rebuild every screen once
    // the new theme is in place. State (open screens, typed text) is kept.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      void rebuild(Element el) {
        el.markNeedsBuild();
        el.visitChildren(rebuild);
      }

      (context as Element).visitChildren(rebuild);
    });
  }

  Brightness get _brightness => switch (_settings.themeMode) {
        ThemeMode.dark => Brightness.dark,
        ThemeMode.light => Brightness.light,
        ThemeMode.system => WidgetsBinding.instance.platformDispatcher.platformBrightness,
      };

  @override
  Widget build(BuildContext context) {
    final brightness = _brightness;
    _builtFor = brightness;
    final theme = AppTheme.build(
      brightness: brightness,
      font: _settings.font.family,
      compact: _settings.compact,
    );
    return MaterialApp(
      title: "NBC Racer",
      debugShowCheckedModeBanner: false,
      theme: theme,
      navigatorKey: navigatorKey,
      scaffoldMessengerKey: messengerKey,
      scrollBehavior: const _SmoothScrollBehavior(),
      builder: (context, child) {
        // Keep AppTheme's colours in step with the theme being shown.
        AppTheme.isDark = _builtFor == Brightness.dark;
        return _DisplayScale(settings: _settings, child: child ?? const SizedBox.shrink());
      },
      home: const _Bootstrap(),
    );
  }
}

/// Applies Settings → Display size (zooms the whole app: text, icons,
/// buttons, spacing), Font size and Bold text, on phones and tablets alike.
/// At 100% the app looks exactly as designed — tablets are no longer
/// enlarged automatically.
class _DisplayScale extends StatelessWidget {
  final AppSettings settings;
  final Widget child;
  const _DisplayScale({required this.settings, required this.child});

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    final textScaler = TextScaler.linear(
      (media.textScaler.scale(14) / 14 * settings.textScale).clamp(0.6, 2.5),
    );
    final scale = settings.displayScale;
    final textOnly = media.copyWith(
      textScaler: textScaler,
      boldText: media.boldText || settings.boldText,
    );
    if ((scale - 1.0).abs() < 0.01) {
      return MediaQuery(data: textOnly, child: child);
    }

    final logical = media.size / scale;
    return FittedBox(
      fit: BoxFit.fill,
      alignment: Alignment.topLeft,
      child: SizedBox(
        width: logical.width,
        height: logical.height,
        child: MediaQuery(
          data: textOnly.copyWith(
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
