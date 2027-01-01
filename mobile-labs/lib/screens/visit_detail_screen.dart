import "dart:convert";
import "package:flutter/material.dart";
import "package:file_picker/file_picker.dart";
import "package:geolocator/geolocator.dart";
import "package:url_launcher/url_launcher.dart";

import "../app_theme.dart";
import "../services/api_client.dart";
import "../widgets/common.dart";
import "presentations_shown_screen.dart";
import "samples_given_screen.dart";

/// Visit Detail Screen
/// Shows visit details, allows check-in, photo upload, and closing visit
class VisitDetailScreen extends StatefulWidget {
  final String visitId;

  const VisitDetailScreen({super.key, required this.visitId});

  @override
  State<VisitDetailScreen> createState() => _VisitDetailScreenState();
}

class _VisitDetailScreenState extends State<VisitDetailScreen> {
  /// Options for "Call objective" when closing a visit.
  static const _callObjectives = ["Thank You Call", "Business Call"];

  Map<String, dynamic>? _visit;
  bool _loading = true;
  bool _checkingIn = false;
  bool _uploadingPhoto = false;
  List<String> _photos = [];

  @override
  void initState() {
    super.initState();
    _loadVisit();
  }

  Future<void> _loadVisit() async {
    setState(() => _loading = true);
    try {
      final data = await ApiClient.instance.get("/visits/${widget.visitId}");
      setState(() {
        _visit = data["visit"];
        _photos = List<String>.from(_visit!["photos"] ?? []);
        _loading = false;
      });
    } catch (e) {
      if (mounted) {
        showError(context, "Failed to load visit: $e");
        setState(() => _loading = false);
      }
    }
  }

  Future<void> _checkIn() async {
    setState(() => _checkingIn = true);
    try {
      // Get current location
      final position = await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.high,
      );

      // Checked here for an instant answer, and again on the server (which
      // has the final say): a doctor visit opens only within
      // [_checkInRadiusMeters] of the doctor's saved location, and never
      // from a mock (fake GPS) location.
      if (str(_visit?["visitType"]) != "firm") {
        if (position.isMocked) {
          if (mounted) _showCheckInRefused("A fake GPS (mock location) app is on. Turn it off to check in.");
          return;
        }
        final targets = await _doctorLocations();
        if (targets.isNotEmpty) {
          final distance = targets
              .map((t) => Geolocator.distanceBetween(position.latitude, position.longitude, t.$1, t.$2))
              .reduce((a, b) => a < b ? a : b)
              .round();
          if (distance > _checkInRadiusMeters) {
            final away = distance >= 1000 ? "${(distance / 1000).toStringAsFixed(1)} km" : "$distance m";
            final name = str(_visit?["doctor"]).isEmpty ? "the doctor" : str(_visit?["doctor"]);
            if (mounted) {
              _showCheckInRefused(
                "You are not at $name's location: you are $away away. "
                "Go within $_checkInRadiusMeters m of the clinic to check in.",
              );
            }
            return;
          }
        }
      }

      final payload = {
        "lat": position.latitude,
        "lng": position.longitude,
        "accuracy": position.accuracy,
        "isMocked": position.isMocked,
      };

      await ApiClient.instance.put(
        "/visits/${widget.visitId}/check-in",
        payload,
      );

      if (mounted) {
        showMessage(context, "Checked in successfully!");
        _loadVisit(); // Refresh
      }
    } on ApiException catch (e) {
      if (mounted) _showCheckInRefused(e.message);
    } catch (e) {
      if (mounted) showError(context, "Check-in failed: $e");
    } finally {
      if (mounted) setState(() => _checkingIn = false);
    }
  }

  /// How close (in metres) the employee must be to the doctor to check in.
  /// Same as CHECK_IN_RADIUS_METERS on the server.
  static const _checkInRadiusMeters = 100;

  double? _num(Object? v) => v is num ? v.toDouble() : double.tryParse("${v ?? ""}");

  /// The doctor's saved location(s): the one stored on the visit when it was
  /// planned, or else looked up by name in the directory (a doctor whose
  /// location was added after planning). Empty when none is saved.
  Future<List<(double, double)>> _doctorLocations() async {
    (double, double)? point(Object? geo) {
      if (geo is! Map) return null;
      final lat = _num(geo["lat"]);
      final lng = _num(geo["lng"]);
      return lat == null || lng == null ? null : (lat, lng);
    }

    final stored = point(_visit?["targetGeo"]) ??
        (_visit?["status"] == "planned" && _visit?["checkInAt"] == null ? point(_visit?["geo"]) : null);
    if (stored != null) return [stored];

    final name = str(_visit?["doctor"]).trim().toLowerCase();
    if (name.isEmpty) return [];
    try {
      final data = await ApiClient.instance.get("/doctors", query: {"q": str(_visit?["doctor"]).trim()});
      return [
        for (final d in (data["items"] as List? ?? const []))
          if (d is Map && str(d["name"]).trim().toLowerCase() == name && d["location"] is Map)
            if (_num(d["location"]["latitude"]) case final lat?)
              if (_num(d["location"]["longitude"]) case final lng?) (lat, lng),
      ];
    } catch (_) {
      return []; // Offline: the server checks again.
    }
  }

  void _showCheckInRefused(String message) {
    showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        icon: const Icon(Icons.wrong_location_rounded, color: Colors.redAccent, size: 28),
        title: const Text("Cannot check in"),
        content: Text(message),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text("OK")),
          FilledButton.icon(
            onPressed: () {
              Navigator.pop(context);
              _getDirections();
            },
            icon: const Icon(Icons.directions),
            label: const Text("Directions"),
          ),
        ],
      ),
    );
  }

  Future<void> _getDirections() async {
    // The doctor's saved location; older planned visits kept it in `geo`.
    final planned = _visit?["status"] == "planned";
    final oldGeo = _visit?["geo"];
    final geo = (_visit?["targetGeo"] ?? (planned ? oldGeo : null)) as Map?;
    final lat = geo?["lat"];
    final lng = geo?["lng"];
    final destination = lat != null && lng != null
        ? "$lat,$lng"
        : (_visit?["clinicAddress"]?.toString().trim().isNotEmpty == true
            ? _visit!["clinicAddress"].toString()
            : _visit?["doctor"]?.toString() ?? "");
    if (destination.isEmpty) {
      if (mounted) showError(context, "This visit has no doctor address or location.");
      return;
    }
    final uri = Uri.https("www.google.com", "/maps/dir/", {"api": "1", "destination": destination});
    if (!await launchUrl(uri, mode: LaunchMode.externalApplication) && mounted) {
      showError(context, "Could not open Maps.");
    }
  }

  Future<void> _uploadPhoto() async {
    try {
      setState(() => _uploadingPhoto = true);

      final files = await FilePicker.pickFiles(
        type: FileType.image,
      );

      if (files != null && files.isNotEmpty) {
        final file = files.first;
        final bytes = await file.readAsBytes();

        if (bytes != null) {
          final base64Image = base64Encode(bytes);

          // Update visit with new photo
          final currentPhotos = List<String>.from(_visit!["photos"] ?? []);
          currentPhotos.add(base64Image);

          await ApiClient.instance.patch("/visits/${widget.visitId}", {
            "photos": currentPhotos,
          });

          if (mounted) {
            showMessage(context, "Photo uploaded!");
            _loadVisit(); // Refresh
          }
        }
      }
    } catch (e) {
      if (mounted) showError(context, "Photo upload failed: $e");
    } finally {
      if (mounted) setState(() => _uploadingPhoto = false);
    }
  }

  Future<void> _closeVisit() async {
    final metDoctor = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text("Did you meet the doctor?"),
        content: const Text("Choose Yes to record presentations and samples, or No to close with a reason."),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text("Cancel")),
          OutlinedButton(onPressed: () => Navigator.pop(context, false), child: const Text("No")),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text("Yes")),
        ],
      ),
    );
    if (metDoctor == null) return;
    if (!metDoctor) {
      final reason = await _reasonForNoVisit();
      if (reason == null || reason.isEmpty) return;
      await ApiClient.instance.put("/visits/${widget.visitId}/close", {"metDoctor": false, "notMetReason": reason});
      if (mounted) Navigator.of(context).pop(true);
      return;
    }
    // Step by step: Presentations → Samples → Close. Back (the phone's Back
    // or the dialog's Back) returns to the previous step with what was
    // already chosen; Back on the first step returns to the visit.
    List<Map<String, dynamic>>? presentationsShown;
    List<Map<String, dynamic>>? samplesGiven;
    Map<String, String>? lastDetails;
    Map<String, String>? closeDetails;
    var step = 0;
    while (closeDetails == null) {
      if (!mounted || step < 0) return;
      switch (step) {
        case 0:
          final result = await Navigator.of(context).push<List<Map<String, dynamic>>>(
            MaterialPageRoute(
              builder: (_) => PresentationsShownScreen(
                doctorName: str(_visit?["doctor"]),
                initialSelected: [for (final p in presentationsShown ?? const []) str(p["presentationId"])],
              ),
            ),
          );
          if (result == null) {
            step--;
          } else {
            presentationsShown = result;
            step++;
          }
        case 1:
          final result = await Navigator.of(context).push<List<Map<String, dynamic>>>(
            MaterialPageRoute(
              builder: (_) => SamplesGivenScreen(visitId: widget.visitId, initialSamples: samplesGiven ?? const []),
            ),
          );
          if (result == null) {
            step--;
          } else {
            samplesGiven = result;
            step++;
          }
        default:
          final shown = presentationsShown ?? const [];
          final given = samplesGiven ?? const [];
          final details = await showDialog<Map<String, String>>(
            context: context,
            barrierDismissible: false,
            builder: (context) {
              String? objective = lastDetails?["objective"];
              var objectiveMissing = false;
              final remarks = TextEditingController(text: lastDetails?["remarks"] ?? "");
              final extraInfo = TextEditingController(text: lastDetails?["extraInfo"] ?? "");
              return StatefulBuilder(
                builder: (context, setDialogState) => AlertDialog(
                title: const Text("Close Visit"),
                content: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      "Presentations Shown: ${shown.length}\n"
                      "Samples Given: ${given.length}",
                      style: const TextStyle(fontSize: 14),
                    ),
                    const SizedBox(height: 16),
                    DropdownButtonFormField<String>(
                      value: objective,
                      isExpanded: true,
                      decoration: InputDecoration(
                        labelText: "Call objective *",
                        border: const OutlineInputBorder(),
                        errorText: objectiveMissing ? "Please select a call objective" : null,
                      ),
                      items: _callObjectives
                          .map((o) => DropdownMenuItem(value: o, child: Text(o)))
                          .toList(),
                      onChanged: (v) => setDialogState(() {
                        objective = v;
                        objectiveMissing = false;
                      }),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: remarks,
                      decoration: const InputDecoration(
                        labelText: "Remarks (Optional)",
                        border: OutlineInputBorder(),
                      ),
                      maxLines: 3,
                    ),
                    const SizedBox(height: 12),
                    TextField(controller: extraInfo, decoration: const InputDecoration(labelText: "Any important information", border: OutlineInputBorder()), maxLines: 3),
                  ],
                ),
                actions: [
                  TextButton(
                    // Back to Samples, keeping what was typed here.
                    onPressed: () => Navigator.of(context).pop({
                      "back": "1",
                      if (objective != null) "objective": objective!,
                      "remarks": remarks.text,
                      "extraInfo": extraInfo.text,
                    }),
                    child: const Text("Back"),
                  ),
                  ElevatedButton(
                    onPressed: () {
                      if (objective == null) {
                        setDialogState(() => objectiveMissing = true);
                        return;
                      }
                      Navigator.of(context).pop({"objective": objective!, "remarks": remarks.text.trim(), "extraInfo": extraInfo.text.trim()});
                    },
                    child: const Text("Close Visit"),
                  ),
                ],
                ),
              );
            },
          );
          if (details == null || details["back"] != null) {
            lastDetails = details ?? lastDetails;
            step--;
          } else {
            closeDetails = details;
          }
      }
    }
    final presentations = presentationsShown ?? const [];
    final samples = samplesGiven ?? const [];

    // Close the visit
    try {
      final payload = {
        "metDoctor": true,
        "presentationsShown": presentations,
        "samplesGiven": samples,
        "callObjective": closeDetails["objective"],
        "remarks": closeDetails["remarks"],
        "extraInfo": closeDetails["extraInfo"],
      };

      await ApiClient.instance.put("/visits/${widget.visitId}/close", payload);

      if (!mounted) return;
      showMessage(context, "Visit closed successfully!");
      Navigator.of(context).pop(true); // Return to list
    } catch (e) {
      if (mounted) showError(context, "Failed to close visit: $e");
    }
  }

  Future<String?> _reasonForNoVisit() async {
    final controller = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text("Why was the doctor not met?"),
        content: TextField(controller: controller, autofocus: true, maxLines: 3, decoration: const InputDecoration(labelText: "Reason *")),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text("Cancel")),
          FilledButton(onPressed: () => Navigator.pop(context, controller.text.trim()), child: const Text("Close visit")),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading || _visit == null) {
      return Scaffold(
        appBar: AppBar(title: const Text("Visit Details")),
        body: const Center(child: CircularProgressIndicator()),
      );
    }

    // A chemist / hospital visit has `firm` instead of `doctor`.
    final doctor = (_visit!["doctor"] ?? "").toString().isEmpty && _visit!["firm"] != null ? _visit!["firm"] : _visit!["doctor"];
    final status = _visit!["status"] ?? "planned";
    final doctorName = doctor is Map ? doctor["name"]?.toString() ?? "Unknown Doctor" : doctor?.toString() ?? "Unknown Doctor";
    final hospitalName = doctor is Map ? doctor["hospitalName"]?.toString() ?? "" : _visit!["clinicAddress"]?.toString() ?? "";
    // Shown in IST: the server sends UTC.
    final plannedDate = _visit!["plannedDate"];
    final checkedInAt = _visit!["checkInAt"];
    final closedAt = _visit!["checkOutAt"];
    // I Am Here and Close only on the visit's own day (IST): a visit planned
    // for tomorrow waits for tomorrow.
    final visitDay = str(plannedDate).isNotEmpty ? str(plannedDate) : str(_visit!["visitDate"]);
    final day = visitDay.length >= 10 ? visitDay.substring(0, 10) : visitDay;
    final today = todayIst();
    final isToday = day.isEmpty || day == today;
    final isFuture = day.isNotEmpty && day.compareTo(today) > 0;

    return Scaffold(
      appBar: AppBar(
        title: const Text("Visit Details"),
        actions: [
          if (status == "open" && isToday)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: FilledButton.icon(
                onPressed: _closeVisit,
                icon: const Icon(Icons.check_circle, size: 20),
                label: const Text("Close"),
                style: FilledButton.styleFrom(
                  backgroundColor: AppTheme.emerald,
                  foregroundColor: Colors.white,
                ),
              ),
            ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          // Doctor Info Card
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    doctorName,
                    style: const TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    hospitalName,
                    style: TextStyle(fontSize: 16, color: Colors.grey.shade700),
                  ),
                  const SizedBox(height: 12),
                  Divider(color: AppTheme.border),
                  const SizedBox(height: 12),
                  if (plannedDate != null)
                    _buildInfoRow(
                      Icons.calendar_today,
                      "Planned Date",
                      fmtDate(plannedDate),
                    ),
                  if (checkedInAt != null)
                    _buildInfoRow(
                      Icons.login,
                      "Checked In",
                      fmtDateTime(checkedInAt),
                    ),
                  if (closedAt != null)
                    _buildInfoRow(
                      Icons.check,
                      "Closed",
                      fmtDateTime(closedAt),
                    ),
                  if (_visit!["modeOfTransport"] != null)
                    _buildInfoRow(
                      Icons.directions_car,
                      "Transport",
                      _visit!["modeOfTransport"],
                    ),
                ],
              ),
            ),
          ),

          const SizedBox(height: 16),

          OutlinedButton.icon(
            onPressed: _getDirections,
            icon: const Icon(Icons.directions),
            label: const Text("Get directions"),
          ),
          const SizedBox(height: 12),

          // Check-in Button (if planned, on its day)
          if ((status == "planned" || status == "open") && !isToday)
            Card(
              color: Colors.orange.shade50,
              child: ListTile(
                leading: const Icon(Icons.event, color: Colors.orange),
                title: Text(
                  isFuture
                      ? "Planned for ${fmtDate(day)}"
                      : "This visit was for ${fmtDate(day)}",
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
                subtitle: Text(
                  isFuture
                      ? "I Am Here and Close Visit open on that day."
                      : "It can no longer be checked in to or closed.",
                ),
              ),
            ),
          if (status == "planned" && isToday)
            ElevatedButton.icon(
              onPressed: _checkingIn ? null : _checkIn,
              icon: _checkingIn
                  ? const SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : const Icon(Icons.location_on),
              label: const Text("I Am Here (Check In)"),
              style: ElevatedButton.styleFrom(
                padding: const EdgeInsets.all(16),
                backgroundColor: Colors.green,
                foregroundColor: Colors.white,
              ),
            ),

          const SizedBox(height: 16),

          // Photos Section
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        "Photos",
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      if (status == "open")
                        TextButton.icon(
                          onPressed: _uploadingPhoto ? null : _uploadPhoto,
                          icon: _uploadingPhoto
                              ? const SizedBox(
                                  width: 16,
                                  height: 16,
                                  child: CircularProgressIndicator(strokeWidth: 2),
                                )
                              : const Icon(Icons.add_a_photo, size: 18),
                          label: const Text("Add Photo"),
                        ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  if (_photos.isEmpty)
                    Center(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          children: [
                            Icon(
                              Icons.photo_library,
                              size: 48,
                              color: AppTheme.border,
                            ),
                            const SizedBox(height: 8),
                            Text(
                              "No photos yet",
                              style: TextStyle(color: Colors.grey.shade600),
                            ),
                          ],
                        ),
                      ),
                    )
                  else
                    GridView.builder(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: 3,
                        crossAxisSpacing: 8,
                        mainAxisSpacing: 8,
                      ),
                      itemCount: _photos.length,
                      itemBuilder: (context, index) {
                        return Container(
                          decoration: BoxDecoration(
                            color: AppTheme.surfaceMuted,
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: const Icon(
                            Icons.photo,
                            size: 32,
                            color: AppTheme.indigo,
                          ),
                        );
                      },
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildInfoRow(IconData icon, String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        children: [
          Icon(icon, size: 18, color: AppTheme.indigo),
          const SizedBox(width: 8),
          Text(
            "$label:",
            style: TextStyle(fontSize: 14, color: Colors.grey.shade700),
          ),
          const SizedBox(width: 8),
          Text(
            value,
            style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500),
          ),
        ],
      ),
    );
  }
}
