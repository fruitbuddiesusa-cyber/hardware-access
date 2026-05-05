// Shared device simulation logic used by both the action route and chat route

function randFloat(min: number, max: number, decimals = 2): number {
  return parseFloat((Math.random() * (max - min) + min).toFixed(decimals));
}

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// ─── Camera simulation ───────────────────────────────────────────────
function simulateCameraAction(action: string, params: Record<string, unknown>): Record<string, unknown> {
  switch (action) {
    case 'capture_photo':
      return {
        success: true,
        data: {
          fileUrl: `/captures/photo_${Date.now()}.jpg`,
          resolution: '8192x5464',
          iso: params.iso || '400',
          shutter: params.shutter || '1/200',
          aperture: params.aperture || 'f/2.8',
          fileSize: `${randFloat(15, 45, 1)}MB`,
          timestamp: new Date().toISOString(),
        },
        message: 'Photo captured successfully',
      };
    case 'capture_video':
      return {
        success: true,
        data: {
          fileUrl: `/captures/video_${Date.now()}.mp4`,
          resolution: '3840x2160',
          duration: params.duration || '10s',
          frameRate: params.frameRate || '60fps',
          codec: 'H.265',
          fileSize: `${randFloat(100, 500, 0)}MB`,
          timestamp: new Date().toISOString(),
        },
        message: 'Video recording completed',
      };
    case 'live_view':
      return {
        success: true,
        data: {
          streamUrl: `/stream/camera_live_${Date.now()}`,
          resolution: '1920x1080',
          frameRate: '30fps',
          status: 'streaming',
        },
        message: 'Live view started',
      };
    case 'change_settings':
      return {
        success: true,
        data: {
          applied: params,
          previousSettings: { iso: '200', shutter: '1/100', aperture: 'f/4.0' },
        },
        message: 'Camera settings updated',
      };
    case 'zoom':
      return {
        success: true,
        data: {
          zoomLevel: params.level || '2x',
          opticalZoom: '0.5x - 7.1x',
          currentFocalLength: `${randInt(24, 200)}mm`,
        },
        message: `Zoom set to ${params.level || '2x'}`,
      };
    case 'focus':
      return {
        success: true,
        data: {
          focusMode: params.mode || 'auto',
          focusPoint: params.point || 'center',
          confirmed: true,
        },
        message: `Focus ${params.mode || 'auto'} at ${params.point || 'center'}`,
      };
    default:
      return {
        success: true,
        data: { action, params, executed: true },
        message: `Camera action "${action}" executed`,
      };
  }
}

// ─── 3D Printer simulation ───────────────────────────────────────────
function simulate3DPrinterAction(action: string, params: Record<string, unknown>): Record<string, unknown> {
  switch (action) {
    case 'start_print':
      return {
        success: true,
        data: {
          jobId: `print_${Date.now()}`,
          file: params.file || 'model.gcode',
          progress: 0,
          estimatedTime: params.estimatedTime || `${randInt(1, 6)}h ${randInt(0, 59)}m`,
          bedTemp: 60,
          nozzleTemp: 210,
          status: 'printing',
        },
        message: 'Print job started',
      };
    case 'pause':
      return {
        success: true,
        data: {
          progress: randInt(20, 80),
          currentLayer: randInt(50, 200),
          totalLayers: randInt(200, 500),
          nozzleTemp: 210,
          bedTemp: 60,
          status: 'paused',
        },
        message: 'Print paused',
      };
    case 'resume':
      return {
        success: true,
        data: {
          status: 'printing',
          currentLayer: randInt(50, 200),
          totalLayers: randInt(200, 500),
          nozzleTemp: 210,
          bedTemp: 60,
        },
        message: 'Print resumed',
      };
    case 'cancel':
      return {
        success: true,
        data: { status: 'cancelled', progress: 0, nozzleTemp: 'cooling', bedTemp: 'cooling' },
        message: 'Print cancelled',
      };
    case 'move': {
      const axis = (params.axis as string) || 'X';
      const distance = (params.distance as number) || 10;
      return {
        success: true,
        data: {
          axis,
          distance,
          newPosition: { X: randFloat(0, 220, 1), Y: randFloat(0, 220, 1), Z: randFloat(0, 250, 1) },
          feedRate: 3000,
        },
        message: `Moved ${axis}-axis by ${distance}mm`,
      };
    }
    case 'temperature': {
      const target = params.target || 'nozzle';
      const temp = params.temperature || 210;
      return {
        success: true,
        data: {
          target,
          setTemperature: temp,
          currentTemperature: randInt(Number(temp) - 5, Number(temp) + 2),
          heating: true,
        },
        message: `${target} temperature set to ${temp}°C`,
      };
    }
    case 'home':
      return {
        success: true,
        data: { position: { X: 0, Y: 0, Z: 0 }, status: 'homed' },
        message: 'Axes homed successfully',
      };
    case 'status':
      return {
        success: true,
        data: {
          status: 'idle',
          nozzleTemp: randInt(25, 30),
          bedTemp: randInt(25, 30),
          progress: 0,
          position: { X: randFloat(0, 220, 1), Y: randFloat(0, 220, 1), Z: randFloat(0, 250, 1) },
          filamentRemaining: `${randFloat(10, 100, 1)}m`,
        },
        message: 'Printer status retrieved',
      };
    default:
      return {
        success: true,
        data: { action, params, executed: true },
        message: `3D printer action "${action}" executed`,
      };
  }
}

// ─── Drone simulation ────────────────────────────────────────────────
function simulateDroneAction(action: string, params: Record<string, unknown>): Record<string, unknown> {
  switch (action) {
    case 'arm':
      return {
        success: true,
        data: {
          armed: true,
          gpsLock: true,
          satellites: randInt(8, 16),
          mode: 'STABILIZE',
          battery: `${randInt(70, 100)}%`,
        },
        message: 'Drone armed and ready',
      };
    case 'takeoff': {
      const altitude = params.altitude || 10;
      return {
        success: true,
        data: {
          status: 'flying',
          altitude,
          targetAltitude: altitude,
          verticalSpeed: '2.5 m/s',
          heading: randInt(0, 360),
          battery: `${randInt(70, 100)}%`,
          gps: { lat: randFloat(37.7, 37.8, 6), lng: randFloat(-122.5, -122.4, 6) },
        },
        message: `Taking off to ${altitude}m altitude`,
      };
    }
    case 'land':
      return {
        success: true,
        data: {
          status: 'landing',
          altitude: randFloat(0.5, 5, 1),
          verticalSpeed: '-1.5 m/s',
          descentRate: '1.5 m/s',
          battery: `${randInt(30, 80)}%`,
        },
        message: 'Landing initiated',
      };
    case 'goto': {
      const lat = params.lat || randFloat(37.7, 37.8, 6);
      const lng = params.lng || randFloat(-122.5, -122.4, 6);
      return {
        success: true,
        data: {
          status: 'navigating',
          target: { lat, lng },
          currentAltitude: randFloat(10, 30, 1),
          speed: `${randFloat(3, 12, 1)} m/s`,
          heading: randInt(0, 360),
          distanceToTarget: `${randFloat(10, 500, 1)}m`,
          estimatedArrival: `${randInt(5, 120)}s`,
          battery: `${randInt(50, 90)}%`,
        },
        message: `Navigating to ${lat}, ${lng}`,
      };
    }
    case 'capture':
      return {
        success: true,
        data: {
          fileUrl: `/captures/drone_${Date.now()}.jpg`,
          type: params.type || 'photo',
          resolution: '48MP',
          altitude: randFloat(10, 50, 1),
          gps: { lat: randFloat(37.7, 37.8, 6), lng: randFloat(-122.5, -122.4, 6) },
          gimbalAngle: params.gimbalAngle || '-90°',
          timestamp: new Date().toISOString(),
        },
        message: `Aerial ${params.type || 'photo'} captured`,
      };
    case 'return':
      return {
        success: true,
        data: {
          status: 'returning_home',
          homeDistance: `${randFloat(50, 500, 1)}m`,
          altitude: randFloat(20, 50, 1),
          speed: `${randFloat(5, 15, 1)} m/s`,
          battery: `${randInt(30, 70)}%`,
          estimatedArrival: `${randInt(30, 180)}s`,
        },
        message: 'Returning to home position',
      };
    case 'set_speed':
      return {
        success: true,
        data: { speed: params.speed || '5 m/s', mode: params.mode || 'normal' },
        message: `Speed set to ${params.speed || '5 m/s'}`,
      };
    case 'telemetry':
      return {
        success: true,
        data: {
          altitude: randFloat(5, 100, 1),
          speed: `${randFloat(0, 15, 1)} m/s`,
          heading: randInt(0, 360),
          battery: `${randInt(30, 100)}%`,
          gps: { lat: randFloat(37.7, 37.8, 6), lng: randFloat(-122.5, -122.4, 6) },
          satellites: randInt(8, 18),
          signalStrength: `${randInt(60, 100)}%`,
          flightMode: 'GPS',
          flightTime: `${randInt(2, 25)}m ${randInt(0, 59)}s`,
        },
        message: 'Telemetry data retrieved',
      };
    default:
      return {
        success: true,
        data: { action, params, executed: true },
        message: `Drone action "${action}" executed`,
      };
  }
}

// ─── Webcam simulation ───────────────────────────────────────────────
function simulateWebcamAction(action: string, params: Record<string, unknown>): Record<string, unknown> {
  switch (action) {
    case 'capture_photo':
      return {
        success: true,
        data: {
          fileUrl: `/captures/webcam_${Date.now()}.jpg`,
          resolution: '1920x1080',
          fileSize: `${randFloat(1, 5, 1)}MB`,
          timestamp: new Date().toISOString(),
        },
        message: 'Webcam photo captured',
      };
    case 'start_stream':
      return {
        success: true,
        data: {
          streamUrl: `/stream/webcam_${Date.now()}`,
          resolution: '1920x1080',
          frameRate: '30fps',
          status: 'streaming',
        },
        message: 'Webcam stream started',
      };
    case 'stop_stream':
      return {
        success: true,
        data: { status: 'stopped' },
        message: 'Webcam stream stopped',
      };
    default:
      return {
        success: true,
        data: { action, params, executed: true },
        message: `Webcam action "${action}" executed`,
      };
  }
}

// ─── Microcontroller simulation ──────────────────────────────────────
function simulateMicrocontrollerAction(action: string, params: Record<string, unknown>): Record<string, unknown> {
  switch (action) {
    case 'digital_write': {
      const pin = params.pin || 13;
      const value = params.value || 'HIGH';
      return {
        success: true,
        data: { pin, value, type: 'digital' },
        message: `Pin ${pin} set to ${value}`,
      };
    }
    case 'analog_write': {
      const pin = params.pin || 9;
      const value = params.value || 128;
      return {
        success: true,
        data: { pin, value, type: 'analog', pwmRange: '0-255' },
        message: `Pin ${pin} set to PWM value ${value}`,
      };
    }
    case 'analog_read': {
      const pin = params.pin || 0;
      return {
        success: true,
        data: { pin, value: randInt(0, 1023), type: 'analog', voltage: `${randFloat(0, 5, 2)}V` },
        message: `Analog read from pin ${pin}`,
      };
    }
    case 'upload_code':
      return {
        success: true,
        data: {
          compiled: true,
          uploaded: true,
          flashSize: `${randInt(2, 32)}KB`,
          uploadTime: `${randFloat(1, 5, 1)}s`,
        },
        message: 'Code uploaded successfully',
      };
    default:
      return {
        success: true,
        data: { action, params, executed: true },
        message: `Microcontroller action "${action}" executed`,
      };
  }
}

// ─── Sensor simulation ───────────────────────────────────────────────
function simulateSensorAction(action: string, params: Record<string, unknown>): Record<string, unknown> {
  switch (action) {
    case 'read':
      return {
        success: true,
        data: {
          temperature: `${randFloat(18, 32, 1)}°C`,
          humidity: `${randFloat(30, 80, 1)}%`,
          pressure: `${randFloat(990, 1020, 1)} hPa`,
          timestamp: new Date().toISOString(),
          unit: params.unit || 'metric',
        },
        message: 'Sensor data read successfully',
      };
    case 'calibrate':
      return {
        success: true,
        data: {
          calibrationComplete: true,
          offset: { temp: randFloat(-0.5, 0.5, 2), humidity: randFloat(-1, 1, 1) },
        },
        message: 'Sensor calibrated',
      };
    case 'configure':
      return {
        success: true,
        data: { config: params, applied: true },
        message: 'Sensor configured',
      };
    default:
      return {
        success: true,
        data: { action, params, executed: true },
        message: `Sensor action "${action}" executed`,
      };
  }
}

// ─── Robot Arm simulation ────────────────────────────────────────────
function simulateRobotArmAction(action: string, params: Record<string, unknown>): Record<string, unknown> {
  switch (action) {
    case 'move': {
      const joint = params.joint || 'all';
      const angle = params.angle || 0;
      return {
        success: true,
        data: {
          joint,
          angle,
          position: {
            j1: randInt(-180, 180), j2: randInt(-90, 90), j3: randInt(-90, 90),
            j4: randInt(-180, 180), j5: randInt(-90, 90), j6: randInt(-180, 180),
          },
          speed: params.speed || '50%',
        },
        message: `Robot arm moved joint ${joint} to ${angle}°`,
      };
    }
    case 'grab':
      return {
        success: true,
        data: {
          gripperStatus: 'closed',
          force: params.force || '50%',
          objectDetected: Math.random() > 0.3,
        },
        message: 'Gripper closed',
      };
    case 'release':
      return {
        success: true,
        data: { gripperStatus: 'open', force: '0%' },
        message: 'Gripper released',
      };
    case 'home':
      return {
        success: true,
        data: { position: { j1: 0, j2: 0, j3: 0, j4: 0, j5: 0, j6: 0 }, status: 'homed' },
        message: 'Robot arm homed',
      };
    default:
      return {
        success: true,
        data: { action, params, executed: true },
        message: `Robot arm action "${action}" executed`,
      };
  }
}

// ─── Printer simulation ──────────────────────────────────────────────
function simulatePrinterAction(action: string, params: Record<string, unknown>): Record<string, unknown> {
  switch (action) {
    case 'print':
      return {
        success: true,
        data: {
          jobId: `print_${Date.now()}`,
          document: params.document || 'document.pdf',
          pages: randInt(1, 20),
          copies: params.copies || 1,
          status: 'printing',
          progress: 0,
        },
        message: 'Print job submitted',
      };
    case 'scan':
      return {
        success: true,
        data: {
          fileUrl: `/scans/scan_${Date.now()}.pdf`,
          resolution: params.resolution || '300dpi',
          format: params.format || 'PDF',
          pages: 1,
        },
        message: 'Document scanned',
      };
    case 'status':
      return {
        success: true,
        data: {
          status: 'ready',
          tonerLevel: `${randInt(20, 100)}%`,
          paperTray: `${randInt(50, 250)} sheets`,
          queueLength: randInt(0, 5),
        },
        message: 'Printer status retrieved',
      };
    default:
      return {
        success: true,
        data: { action, params, executed: true },
        message: `Printer action "${action}" executed`,
      };
  }
}

// ─── Humanoid simulation ─────────────────────────────────────────────
function simulateHumanoidAction(action: string, params: Record<string, unknown>): Record<string, unknown> {
  switch (action) {
    case 'stand_up':
      return {
        success: true,
        data: { posture: 'standing', balance: 'stable', battery: `${randInt(60, 95)}%` },
        message: 'Humanoid standing up',
      };
    case 'sit_down':
      return {
        success: true,
        data: { posture: 'seated', balance: 'stable', battery: `${randInt(60, 95)}%` },
        message: 'Humanoid sitting down',
      };
    case 'walk_to': {
      const x = params.x || 1.0;
      const y = params.y || 0.0;
      return {
        success: true,
        data: { status: 'walking', target: { x, y }, speed: `${randFloat(0.3, 1.2, 1)} m/s`, battery: `${randInt(55, 90)}%` },
        message: `Walking to (${x}, ${y})`,
      };
    }
    case 'pick_up':
      return {
        success: true,
        data: { gripperStatus: 'closed', objectDetected: true, force: `${randFloat(1, 30, 1)}N` },
        message: 'Object picked up',
      };
    case 'wave':
      return {
        success: true,
        data: { arm: params.arm || 'right', gesture: 'wave', duration: '2s' },
        message: 'Waving hand',
      };
    case 'speak':
      return {
        success: true,
        data: { text: params.text || 'Hello', volume: params.volume || 'medium', language: 'en' },
        message: `Speaking: "${params.text || 'Hello'}"`,
      };
    case 'emergency_stop':
      return {
        success: true,
        data: { status: 'stopped', allJointsLocked: true, safeState: true },
        message: 'EMERGENCY STOP — all joints locked',
      };
    default:
      return {
        success: true,
        data: { action, params, executed: true },
        message: `Humanoid action "${action}" executed`,
      };
  }
}

// ─── Phone simulation ────────────────────────────────────────────────
function simulatePhoneAction(action: string, params: Record<string, unknown>): Record<string, unknown> {
  switch (action) {
    case 'screenshot':
      return {
        success: true,
        data: { fileUrl: `/screenshots/phone_${Date.now()}.png`, resolution: '1080x2400', fileSize: `${randFloat(0.5, 3, 1)}MB` },
        message: 'Screenshot captured',
      };
    case 'tap':
      return {
        success: true,
        data: { x: params.x || 540, y: params.y || 1200, duration: '100ms' },
        message: `Tap at (${params.x || 540}, ${params.y || 1200})`,
      };
    case 'type_text':
      return {
        success: true,
        data: { text: params.text || '', method: 'ime_inject' },
        message: `Typed: "${(params.text as string || '').slice(0, 30)}"`,
      };
    case 'open_app':
      return {
        success: true,
        data: { app: params.app || 'settings', launched: true },
        message: `Opened ${params.app || 'settings'}`,
      };
    case 'take_phone_photo':
      return {
        success: true,
        data: { fileUrl: `/captures/phone_${Date.now()}.jpg`, resolution: '12MP', camera: params.camera || 'rear' },
        message: 'Phone photo captured',
      };
    case 'send_sms':
      return {
        success: true,
        data: { to: params.to || 'unknown', status: 'sent', timestamp: new Date().toISOString() },
        message: `SMS sent to ${params.to || 'unknown'}`,
      };
    default:
      return {
        success: true,
        data: { action, params, executed: true },
        message: `Phone action "${action}" executed`,
      };
  }
}

// ─── IoT simulation ──────────────────────────────────────────────────
function simulateIoTAction(action: string, params: Record<string, unknown>): Record<string, unknown> {
  switch (action) {
    case 'discover_devices':
      return {
        success: true,
        data: { found: randInt(3, 15), devices: ['smart_light_1', 'thermostat_1', 'lock_1'].slice(0, randInt(1, 3)) },
        message: 'IoT device scan complete',
      };
    case 'turn_on':
      return {
        success: true,
        data: { device: params.device || 'default', state: 'on' },
        message: `${params.device || 'Device'} turned on`,
      };
    case 'turn_off':
      return {
        success: true,
        data: { device: params.device || 'default', state: 'off' },
        message: `${params.device || 'Device'} turned off`,
      };
    case 'toggle':
      return {
        success: true,
        data: { device: params.device || 'default', state: 'toggled' },
        message: `${params.device || 'Device'} toggled`,
      };
    case 'set_brightness':
      return {
        success: true,
        data: { device: params.device || 'light', brightness: params.brightness || 50 },
        message: `Brightness set to ${params.brightness || 50}%`,
      };
    case 'set_temperature':
      return {
        success: true,
        data: { device: params.device || 'thermostat', temperature: params.temperature || 22, unit: '°C' },
        message: `Temperature set to ${params.temperature || 22}°C`,
      };
    case 'get_state':
      return {
        success: true,
        data: { device: params.device || 'default', state: Math.random() > 0.5 ? 'on' : 'off', lastUpdated: new Date().toISOString() },
        message: 'Device state retrieved',
      };
    default:
      return {
        success: true,
        data: { action, params, executed: true },
        message: `IoT action "${action}" executed`,
      };
  }
}

// ─── CNC simulation ──────────────────────────────────────────────────
function simulateCNCAction(action: string, params: Record<string, unknown>): Record<string, unknown> {
  switch (action) {
    case 'home':
      return {
        success: true,
        data: { position: { X: 0, Y: 0, Z: 0 }, status: 'homed' },
        message: 'CNC homed successfully',
      };
    case 'move_to':
      return {
        success: true,
        data: { target: params.target || { X: 0, Y: 0, Z: 0 }, feedRate: params.feedRate || 1000, status: 'moving' },
        message: 'Moving to target position',
      };
    case 'set_spindle':
      return {
        success: true,
        data: { rpm: params.rpm || 10000, direction: params.direction || 'CW', status: 'spinning' },
        message: `Spindle set to ${params.rpm || 10000} RPM`,
      };
    case 'start_job':
      return {
        success: true,
        data: { jobId: `cnc_${Date.now()}`, file: params.file || 'part.nc', progress: 0, estimatedTime: `${randInt(5, 60)}m` },
        message: 'CNC job started',
      };
    case 'pause':
      return {
        success: true,
        data: { progress: randInt(10, 80), status: 'paused', spindle: 'stopped' },
        message: 'CNC job paused',
      };
    case 'stop':
      return {
        success: true,
        data: { status: 'stopped', spindle: 'stopped', position: { X: randFloat(0, 300, 1), Y: randFloat(0, 200, 1), Z: randFloat(0, 100, 1) } },
        message: 'CNC job stopped',
      };
    case 'get_status':
      return {
        success: true,
        data: { status: 'idle', position: { X: randFloat(0, 300, 1), Y: randFloat(0, 200, 1), Z: randFloat(0, 100, 1) }, spindleRpm: 0, enclosure: 'closed' },
        message: 'CNC status retrieved',
      };
    default:
      return {
        success: true,
        data: { action, params, executed: true },
        message: `CNC action "${action}" executed`,
      };
  }
}

// ─── Laser simulation ────────────────────────────────────────────────
function simulateLaserAction(action: string, params: Record<string, unknown>): Record<string, unknown> {
  switch (action) {
    case 'upload_design':
      return {
        success: true,
        data: { file: params.file || 'design.svg', loaded: true, dimensions: { width: 300, height: 200 } },
        message: 'Design uploaded',
      };
    case 'set_power':
      return {
        success: true,
        data: { power: params.power || 50, unit: '%' },
        message: `Laser power set to ${params.power || 50}%`,
      };
    case 'set_speed':
      return {
        success: true,
        data: { speed: params.speed || 100, unit: 'mm/s' },
        message: `Laser speed set to ${params.speed || 100}mm/s`,
      };
    case 'start_cut':
      return {
        success: true,
        data: { jobId: `laser_${Date.now()}`, status: 'cutting', power: params.power || 80, speed: params.speed || 50, estimatedTime: `${randInt(1, 20)}m` },
        message: 'Laser cut started',
      };
    case 'pause':
      return {
        success: true,
        data: { status: 'paused', laserOff: true },
        message: 'Laser cut paused',
      };
    case 'stop':
      return {
        success: true,
        data: { status: 'stopped', laserOff: true, cooling: true },
        message: 'Laser cut stopped',
      };
    default:
      return {
        success: true,
        data: { action, params, executed: true },
        message: `Laser action "${action}" executed`,
      };
  }
}

// ─── AGV simulation ──────────────────────────────────────────────────
function simulateAgvAction(action: string, params: Record<string, unknown>): Record<string, unknown> {
  switch (action) {
    case 'navigate_to': {
      const location = params.location || 'dock_a';
      return {
        success: true,
        data: { status: 'navigating', target: location, speed: `${randFloat(0.5, 1.5, 1)} m/s`, battery: `${randInt(40, 95)}%`, eta: `${randInt(10, 120)}s` },
        message: `Navigating to ${location}`,
      };
    }
    case 'follow_path':
      return {
        success: true,
        data: { pathId: params.pathId || 'path_1', waypoints: randInt(3, 10), status: 'following', speed: `${randFloat(0.3, 1.0, 1)} m/s` },
        message: 'Following path',
      };
    case 'dock':
      return {
        success: true,
        data: { station: params.station || 'dock_1', status: 'docked', charging: true },
        message: 'AGV docked',
      };
    case 'undock':
      return {
        success: true,
        data: { station: params.station || 'dock_1', status: 'undocked', charging: false },
        message: 'AGV undocked',
      };
    case 'load':
      return {
        success: true,
        data: { payload: params.payload || 'package_a', weight: `${randFloat(1, 50, 1)}kg`, status: 'loaded' },
        message: 'Cargo loaded',
      };
    case 'unload':
      return {
        success: true,
        data: { payload: params.payload || 'package_a', status: 'unloaded', weight: '0kg' },
        message: 'Cargo unloaded',
      };
    case 'get_map':
      return {
        success: true,
        data: { mapSize: '100x80m', obstacles: randInt(5, 20), chargingStations: randInt(2, 5) },
        message: 'Map data retrieved',
      };
    default:
      return {
        success: true,
        data: { action, params, executed: true },
        message: `AGV action "${action}" executed`,
      };
  }
}

// ─── Generic device simulation ───────────────────────────────────────
function simulateGenericAction(action: string, params: Record<string, unknown>): Record<string, unknown> {
  switch (action) {
    case 'on':
      return { success: true, data: { status: 'on' }, message: 'Device turned on' };
    case 'off':
      return { success: true, data: { status: 'off' }, message: 'Device turned off' };
    case 'status':
      return {
        success: true,
        data: {
          status: Math.random() > 0.5 ? 'on' : 'off',
          uptime: `${randInt(0, 72)}h ${randInt(0, 59)}m`,
        },
        message: 'Device status retrieved',
      };
    default:
      return {
        success: true,
        data: { action, params, executed: true },
        message: `Action "${action}" executed`,
      };
  }
}

// ─── Main action router (exported) ───────────────────────────────────
export function simulateDeviceAction(
  deviceType: string,
  action: string,
  params: Record<string, unknown>
): Record<string, unknown> {
  switch (deviceType) {
    case 'humanoid':
      return simulateHumanoidAction(action, params);
    case 'camera':
      return simulateCameraAction(action, params);
    case 'printer_3d':
      return simulate3DPrinterAction(action, params);
    case 'drone':
      return simulateDroneAction(action, params);
    case 'phone':
      return simulatePhoneAction(action, params);
    case 'iot':
      return simulateIoTAction(action, params);
    case 'arm':
    case 'robot_arm':
      return simulateRobotArmAction(action, params);
    case 'cnc':
      return simulateCNCAction(action, params);
    case 'laser':
      return simulateLaserAction(action, params);
    case 'agv':
      return simulateAgvAction(action, params);
    case 'sensor':
      return simulateSensorAction(action, params);
    case 'webcam':
      return simulateWebcamAction(action, params);
    case 'microcontroller':
      return simulateMicrocontrollerAction(action, params);
    case 'printer':
      return simulatePrinterAction(action, params);
    default:
      return simulateGenericAction(action, params);
  }
}
