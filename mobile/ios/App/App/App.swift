import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            // The site between the clock and ÉLUE's native tab bar (CapacitorView.swift). The clock
            // area stays cream, so nothing scrolls under it. The keyboard covers the tab bar.
            VStack(spacing: 0) {
                CapacitorView()
                ELUETabBar()
            }
            .background(Color(red: 245 / 255, green: 239 / 255, blue: 230 / 255).ignoresSafeArea())
            .ignoresSafeArea(.keyboard)
            .onOpenURL { url in
                SceneDelegateProxy.shared.handle(openURL: url)
            }
            .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                SceneDelegateProxy.shared.handle(userActivity: activity)
            }
        }
    }
}
