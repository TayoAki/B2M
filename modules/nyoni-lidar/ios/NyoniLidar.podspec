Pod::Spec.new do |s|
  s.name           = 'NyoniLidar'
  s.version        = '1.0.0'
  s.summary        = 'LiDAR depth capture for the Nyoni Couture body scan'
  s.description    = 'Runs the back camera with ARKit scene depth and hands one frame (image, depth, confidence, intrinsics) to the app.'
  s.author         = 'Nyoni Couture'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4'
  }
  s.frameworks     = 'ARKit', 'CoreImage'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
