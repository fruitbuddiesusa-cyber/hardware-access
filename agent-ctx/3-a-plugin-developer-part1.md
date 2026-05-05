# Task 3-a: Plugin Developer (Part 1)

## Summary
Rewrote all 4 hardware plugins to properly implement the `HardwarePlugin` interface from `@/hal/types`.

## Files Created/Modified

### 1. `/home/z/my-project/src/hal/plugins/humanoid-unitree.ts`
- **Class**: `UnitreeHumanoidPlugin` implements `HardwarePlugin`
- **Capabilities**: MOVEMENT, MANIPULATION, VISION, AUDIO, LOCOMOTION
- **deviceClass**: "humanoid", connectionType: "wifi", maxUpdateRateHz: 50
- **22 actions** with full simulation:
  - stand_up (2s), sit_down (2s), walk_to (dynamic), walk_path (sequential), turn (rotation-based)
  - pick_up (1.5s), place (1.2s), wave (1s), point_at (0.8s), look_at (0.5s)
  - speak (text-length-based), get_joint_states, get_imu_data, get_camera_feed, get_lidar_scan
  - set_walk_speed, set_grip_force, enable_compliant_mode, enable_rigid_mode
  - get_foot_contacts, get_balance_status, emergency_stop (instant)
- **Internal state**: position {x,y,z}, orientation {roll,pitch,yaw}, battery (85%), 34+ joint positions, walkSpeed, gripForce, holdingObject, mode (compliant/rigid)
- **Battery drain** on every action, state validation (e.g., must stand before walk, can't sit while walking)

### 2. `/home/z/my-project/src/hal/plugins/drone-ardupilot.ts`
- **Class**: `ArduPilotDronePlugin` implements `HardwarePlugin`
- **Capabilities**: MOVEMENT, VISION, SENSING, LOCOMOTION
- **deviceClass**: "drone", connectionType: "wifi", maxUpdateRateHz: 100
- **15 actions** with full simulation:
  - connect_drone, arm (1s), takeoff (altitude-based), land (altitude-based descent)
  - goto_gps (navigation), fly_pattern (circle/grid/zigzag)
  - capture_photo, capture_video, start_livestream, stop_livestream
  - get_telemetry (full data), return_to_home, set_geofence, plan_mission
  - emergency_stop (instant)
- **Internal state**: armed, flying, altitude, GPS {lat,lng}, speed, heading, battery (92%), flightMode (STABILIZE/GPS/AUTO/GUIDED/RTL/LAND), geofence, mission
- **State validation**: can't arm without GPS lock, can't takeoff without arm, can't fly pattern without flying

### 3. `/home/z/my-project/src/hal/plugins/printer-octoprint.ts`
- **Class**: `OctoPrintPlugin` implements `HardwarePlugin`
- **Capabilities**: PRINTING, MANUFACTURING
- **deviceClass**: "printer_3d", connectionType: "wifi", maxUpdateRateHz: 1
- **16 actions** with full simulation:
  - connect_printer, upload_file, slice_model (profile-based)
  - start_print, pause_print, resume_print, cancel_print
  - set_temperature (nozzle/bed, with validation), move_axis, home_axes
  - get_printer_status, get_print_history, extrude
  - set_bed_level (probe points), monitor_print (real-time data)
  - emergency_stop (instant)
- **Internal state**: printing, paused, progress (0-100), nozzleTemp, bedTemp, targets, position {X,Y,Z,E}, currentFile, filamentRemaining
- **Temperature simulation** drifts toward target, print progress auto-advances on getState()

### 4. `/home/z/my-project/src/hal/plugins/camera-gphoto2.ts`
- **Class**: `GPhoto2Plugin` implements `HardwarePlugin`
- **Capabilities**: VISION
- **deviceClass**: "camera", connectionType: "usb", maxUpdateRateHz: 10
- **17 actions** with full simulation:
  - detect_cameras, connect_camera, capture_photo (with settings)
  - capture_bracket (count/ev_step), capture_timelapse (interval/count)
  - capture_hdr, set_camera_setting (5 settings)
  - start_video (resolution/fps), stop_video, live_view_start, live_view_stop
  - focus (mode/point)
  - reconstruct_3d (photos/quality, simulated processing), simplify_mesh (target_faces)
  - export_for_printing (scale), texture_model (model+photos)
  - emergency_stop (instant)
- **Internal state**: connected, capturing, recording, liveViewing, settings {iso, shutter, aperture, whiteBalance, focusMode}, battery (85%), photoCount, storageRemaining (64GB)
- **Storage consumption** on captures, battery drain on all operations

## Key Design Decisions
1. All plugins properly implement the `HardwarePlugin` interface with correct return types (`DeviceInfo`, `DeviceState`, `ActionResult`, `ActionSchema`)
2. `ActionResult` includes: success, data, message, latencyMs, timestamp, warnings, nextSuggestedActions
3. `ActionSchema` uses JSON Schema format for parameters (not custom array format)
4. `ActionSchema` uses `safetyLevel: 'safe' | 'caution' | 'dangerous'` (per spec)
5. `emergencyStop()` completes instantly (0ms latency), sets emergencyStopped flag
6. Battery drains realistically on each action
7. Invalid states return `success: false` with helpful `nextSuggestedActions`
8. All action parameters use the exact names specified in the task requirements
9. Type-checking passes with zero errors in all 4 plugin files
