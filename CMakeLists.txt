cmake_minimum_required(VERSION 3.22)
# macOS: one build for Apple silicon and Intel, back to macOS 11. These must be set before project().
set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "Oldest macOS the build runs on")

set(FLESH_VERSION "0.3.0" CACHE STRING "Version shown in the menu and reported to hosts")
project(Flesh VERSION ${FLESH_VERSION} LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
# Static MSVC runtime so flesh.exe runs on any Windows machine without the VC++ redistributable.
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")

# JUCE: use a local checkout if given (-DFLESH_JUCE_DIR=...), otherwise fetch the pinned release.
set(FLESH_JUCE_DIR "" CACHE PATH "Path to a local JUCE checkout")
if(FLESH_JUCE_DIR)
    add_subdirectory(${FLESH_JUCE_DIR} juce)
else()
    include(FetchContent)
    FetchContent_Declare(juce GIT_REPOSITORY https://github.com/juce-framework/JUCE.git GIT_TAG 8.0.4 GIT_SHALLOW TRUE)
    FetchContent_MakeAvailable(juce)
endif()

# Standalone and VST3 everywhere, plus an Audio Unit on macOS.
set(FLESH_FORMATS Standalone VST3)
if(APPLE)
    list(APPEND FLESH_FORMATS AU)
endif()

juce_add_plugin(Flesh
    COMPANY_NAME "De-Pattern"
    PRODUCT_NAME "flesh"
    BUNDLE_ID "com.depattern.flesh"
    IS_SYNTH TRUE
    NEEDS_MIDI_INPUT TRUE
    NEEDS_MIDI_OUTPUT FALSE
    IS_MIDI_EFFECT FALSE
    EDITOR_WANTS_KEYBOARD_FOCUS TRUE
    COPY_PLUGIN_AFTER_BUILD FALSE
    NEEDS_WEB_BROWSER TRUE
    NEEDS_WEBVIEW2 TRUE
    ICON_BIG "${CMAKE_CURRENT_SOURCE_DIR}/Source/Plugin/icon.png"
    PLUGIN_MANUFACTURER_CODE Dptn
    PLUGIN_CODE Flsh
    FORMATS ${FLESH_FORMATS})

# The surface: the same files run in a browser (with engine.js) and inside the plugin (with the C++ engine).
juce_add_binary_data(FleshUi SOURCES ui/index.html ui/app.js ui/core.js ui/model.js ui/bridge.js ui/fonts/InterTight.ttf ui/fonts/Newsreader-Italic.ttf)
set_target_properties(FleshUi PROPERTIES POSITION_INDEPENDENT_CODE TRUE)

target_sources(Flesh PRIVATE Source/Plugin/PluginProcessor.cpp Source/Plugin/PluginEditor.cpp)
target_compile_definitions(Flesh PUBLIC JUCE_WEB_BROWSER=1 JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING=1 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0 JUCE_DISPLAY_SPLASH_SCREEN=0 _USE_MATH_DEFINES)
if(MSVC)
    target_compile_options(Flesh PRIVATE /utf-8)
endif()
target_link_libraries(Flesh PRIVATE FleshUi juce::juce_audio_utils juce::juce_gui_extra PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_lto_flags)

# The C++ engine against the page's, sample by sample (tools/engine_check.js writes the scenes and compares).
add_executable(flesh_engine_check tools/engine_check.cpp)
target_compile_definitions(flesh_engine_check PRIVATE _USE_MATH_DEFINES)
set_target_properties(flesh_engine_check PROPERTIES EXCLUDE_FROM_ALL TRUE)

# The processor with no window: automation, MIDI learn, motion, the drawn table, the host's clock and the state round trip.
add_executable(flesh_plugin_check tools/plugin_check.cpp)
target_include_directories(flesh_plugin_check PRIVATE $<TARGET_PROPERTY:Flesh,INCLUDE_DIRECTORIES>)
target_compile_definitions(flesh_plugin_check PRIVATE $<TARGET_PROPERTY:Flesh,COMPILE_DEFINITIONS>)
target_link_libraries(flesh_plugin_check PRIVATE Flesh)
set_target_properties(flesh_plugin_check PROPERTIES EXCLUDE_FROM_ALL TRUE)
