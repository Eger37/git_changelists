import * as vscode from 'vscode';
import { ChangelistManager } from './changelistManager';
import { GitService } from './gitService';
import { ChangelistTreeProvider } from './changelistTreeProvider';
import { CommandHandler } from './commands';

let changelistManager: ChangelistManager;
let gitService: GitService;
let treeProvider: ChangelistTreeProvider;
let commandHandler: CommandHandler;

export async function activate(context: vscode.ExtensionContext) {
    console.log('Git Changelists extension is now active');

    // Initialize services
    changelistManager = new ChangelistManager(context);
    gitService = new GitService();

    // Check if we're in a git repository
    const isGitRepo = await gitService.isGitRepository();
    if (!isGitRepo) {
        vscode.window.showWarningMessage('Git Changelists: No Git repository found');
        return;
    }

    // Initialize UI
    treeProvider = new ChangelistTreeProvider(changelistManager, gitService);

    // Register tree view
    const treeView = vscode.window.createTreeView('gitChangelists', {
        treeDataProvider: treeProvider,
        showCollapseAll: true,
        canSelectMany: false
    });

    context.subscriptions.push(treeView);

    // Initialize and register commands
    commandHandler = new CommandHandler(changelistManager, gitService, treeProvider);
    commandHandler.registerCommands(context);

    // Register context menu commands for tree items
    context.subscriptions.push(
        vscode.commands.registerCommand('gitChangelists.commitChangelistFromMenu', async (item) => {
            await vscode.commands.executeCommand('gitChangelists.commitChangelist', item);
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('gitChangelists.deleteChangelistFromMenu', async (item) => {
            await vscode.commands.executeCommand('gitChangelists.deleteChangelist', item);
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('gitChangelists.renameChangelistFromMenu', async (item) => {
            await vscode.commands.executeCommand('gitChangelists.renameChangelist', item);
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('gitChangelists.removeFromChangelistFromMenu', async (item) => {
            await vscode.commands.executeCommand('gitChangelists.removeFromChangelist', item);
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('gitChangelists.moveToChangelistFromMenu', async (item) => {
            await vscode.commands.executeCommand('gitChangelists.moveToChangelist', item);
        })
    );

    // Listen for git repository changes to refresh the view
    context.subscriptions.push(
        gitService.onDidChangeRepository(() => {
            treeProvider.refresh();
        })
    );

    // Auto-refresh when git status changes
    const refreshInterval = setInterval(async () => {
        await gitService.refresh();
    }, 5000); // Refresh every 5 seconds

    context.subscriptions.push(new vscode.Disposable(() => {
        clearInterval(refreshInterval);
    }));

    // Show initial status
    const status = await gitService.getGitStatus();
    console.log(`Git Changelists: Repository status - ${status}`);

    // Register additional context menu items
    updatePackageJsonContextMenus();

    vscode.window.showInformationMessage('Git Changelists extension activated successfully!');
}

export function deactivate() {
    console.log('Git Changelists extension is now deactivated');
}

function updatePackageJsonContextMenus() {
    // This function can be used to dynamically update context menus
    // For now, the menus are defined in package.json
}