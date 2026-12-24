Pod::Spec.new do |s|
  s.name           = 'PoseVideo'
  s.version        = '1.0.0'
  s.summary        = '저장된 영상에서 사람의 관절 위치를 뽑는다'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'one-rm-ai'
  s.homepage       = 'https://github.com/kimgooneya/one-rm-ai'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.swift"
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
