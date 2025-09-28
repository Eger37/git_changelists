import * as vscode from 'vscode';
import { ChangelistManager } from './changelistManager';
import { GitService } from './gitService';
import { ChangelistTreeProvider, ChangelistTreeItem, FileTreeItem } from './changelistTreeProvider';

export class CommandHandler {
    constructor(
        private changelistManager: ChangelistManager,
        private gitService: GitService,
        private treeProvider: ChangelistTreeProvider
    ) {}

    registerCommands(context: vscode.ExtensionContext): void {
        // Create changelist
        context.subscriptions.push(
            vscode.commands.registerCommand('gitChangelists.createChangelist', async () => {
                await this.createChangelist();
            })
        );

        // Add file to changelist (from explorer or SCM)
        context.subscriptions.push(
            vscode.commands.registerCommand('gitChangelists.addToChangelist', async (uri?: vscode.Uri) => {
                await this.addToChangelist(uri);
            })
        );

        // Remove file from changelist
        context.subscriptions.push(
            vscode.commands.registerCommand('gitChangelists.removeFromChangelist', async (item?: FileTreeItem) => {
                await this.removeFromChangelist(item);
            })
        );

        // Commit changelist
        context.subscriptions.push(
            vscode.commands.registerCommand('gitChangelists.commitChangelist', async (item?: ChangelistTreeItem) => {
                await this.commitChangelist(item);
            })
        );

        // Delete changelist
        context.subscriptions.push(
            vscode.commands.registerCommand('gitChangelists.deleteChangelist', async (item?: ChangelistTreeItem) => {
                await this.deleteChangelist(item);
            })
        );

        // Rename changelist
        context.subscriptions.push(
            vscode.commands.registerCommand('gitChangelists.renameChangelist', async (item?: ChangelistTreeItem) => {
                await this.renameChangelist(item);
            })
        );

        // Move file to another changelist
        context.subscriptions.push(
            vscode.commands.registerCommand('gitChangelists.moveToChangelist', async (item?: FileTreeItem) => {
                await this.moveToChangelist(item);
            })
        );

        // Refresh view
        context.subscriptions.push(
            vscode.commands.registerCommand('gitChangelists.refresh', () => {
                this.treeProvider.refresh();
            })
        );
    }

    private async createChangelist(): Promise<void> {
        const name = await vscode.window.showInputBox({
            prompt: 'Enter changelist name',
            placeHolder: 'Feature/Bug fix/etc...',
            validateInput: (value) => {
                if (!value || value.trim().length === 0) {
                    return 'Changelist name cannot be empty';
                }
                return undefined;
            }
        });

        if (name) {
            const id = await this.changelistManager.createChangelist(name.trim());
            vscode.window.showInformationMessage(`Created changelist: ${name}`);
        }
    }

    private async addToChangelist(uri?: vscode.Uri): Promise<void> {
        let targetUri = uri;

        // If no URI provided, try to get from active editor
        if (!targetUri && vscode.window.activeTextEditor) {
            targetUri = vscode.window.activeTextEditor.document.uri;
        }

        if (!targetUri) {
            vscode.window.showErrorMessage('No file selected');
            return;
        }

        // Check if file has git changes
        const gitChanges = await this.gitService.getWorkingTreeChanges();
        const hasChanges = gitChanges.some(change => change.uri.fsPath === targetUri!.fsPath);

        if (!hasChanges) {
            vscode.window.showWarningMessage('File has no changes to add to changelist');
            return;
        }

        // Get list of changelists
        const changelists = this.changelistManager.getChangelists();
        const items = changelists.map(cl => ({
            label: cl.name,
            description: `${cl.files.length} files`,
            changelist: cl
        }));

        // Add option to create new changelist
        items.push({
            label: '$(plus) Create new changelist...',
            description: '',
            changelist: null as any
        });

        const selected = await vscode.window.showQuickPick(items, {
            placeHolder: 'Select changelist to add file to'
        });

        if (!selected) {
            return;
        }

        if (!selected.changelist) {
            // Create new changelist
            await this.createChangelist();
            return;
        }

        // Add file to selected changelist
        const relativePath = this.changelistManager.getRelativePath(targetUri);
        await this.changelistManager.addFileToChangelist(selected.changelist.id, relativePath);

        vscode.window.showInformationMessage(
            `Added ${relativePath} to ${selected.changelist.name}`
        );
    }

    private async removeFromChangelist(item?: FileTreeItem): Promise<void> {
        if (!item) {
            vscode.window.showErrorMessage('No file selected');
            return;
        }

        const relativePath = this.changelistManager.getRelativePath(item.resourceUri!);
        await this.changelistManager.removeFileFromChangelist(item.changelist.id, relativePath);

        vscode.window.showInformationMessage(
            `Removed ${relativePath} from ${item.changelist.name}`
        );
    }

    private async commitChangelist(item?: ChangelistTreeItem): Promise<void> {
        let changelist = item?.changelist;

        if (!changelist) {
            // Show changelist picker
            const changelists = this.changelistManager.getChangelists().filter(cl => cl.files.length > 0);
            if (changelists.length === 0) {
                vscode.window.showWarningMessage('No changelists with files to commit');
                return;
            }

            const items = changelists.map(cl => ({
                label: cl.name,
                description: `${cl.files.length} files`,
                changelist: cl
            }));

            const selected = await vscode.window.showQuickPick(items, {
                placeHolder: 'Select changelist to commit'
            });

            if (!selected) {
                return;
            }

            changelist = selected.changelist;
        }

        if (!changelist || changelist.files.length === 0) {
            vscode.window.showWarningMessage('Changelist is empty');
            return;
        }

        // Get commit message
        const message = await vscode.window.showInputBox({
            prompt: `Enter commit message for ${changelist.name}`,
            placeHolder: 'Commit message...',
            validateInput: (value) => {
                if (!value || value.trim().length === 0) {
                    return 'Commit message cannot be empty';
                }
                return undefined;
            }
        });

        if (!message) {
            return;
        }

        try {
            // Convert relative paths to absolute paths
            const absolutePaths = changelist.files.map(relativePath =>
                this.changelistManager.getAbsolutePath(relativePath)
            );

            // Check which files actually have changes
            const gitChanges = await this.gitService.getWorkingTreeChanges();
            const changedFiles = absolutePaths.filter(filePath =>
                gitChanges.some(change => change.uri.fsPath === filePath)
            );

            if (changedFiles.length === 0) {
                vscode.window.showWarningMessage('No files in changelist have changes to commit');
                return;
            }

            // Commit the files
            await this.gitService.commitFiles(message.trim(), changedFiles);

            // Remove committed files from changelist
            for (const filePath of changedFiles) {
                const relativePath = this.changelistManager.getRelativePath(vscode.Uri.file(filePath));
                await this.changelistManager.removeFileFromChangelist(changelist.id, relativePath);
            }

            vscode.window.showInformationMessage(
                `Committed ${changedFiles.length} files from ${changelist.name}`
            );

            // Clean up empty changelists
            await this.changelistManager.clearEmptyChangelists();

        } catch (error) {
            vscode.window.showErrorMessage(`Failed to commit: ${error}`);
        }
    }

    private async deleteChangelist(item?: ChangelistTreeItem): Promise<void> {
        let changelist = item?.changelist;

        if (!changelist) {
            // Show changelist picker
            const changelists = this.changelistManager.getChangelists()
                .filter(cl => cl.id !== this.changelistManager.getDefaultChangelist().id);

            if (changelists.length === 0) {
                vscode.window.showWarningMessage('No changelists to delete');
                return;
            }

            const items = changelists.map(cl => ({
                label: cl.name,
                description: `${cl.files.length} files`,
                changelist: cl
            }));

            const selected = await vscode.window.showQuickPick(items, {
                placeHolder: 'Select changelist to delete'
            });

            if (!selected) {
                return;
            }

            changelist = selected.changelist;
        }

        if (!changelist) {
            return;
        }

        if (changelist.id === this.changelistManager.getDefaultChangelist().id) {
            vscode.window.showErrorMessage('Cannot delete default changelist');
            return;
        }

        // Confirm deletion
        const choice = await vscode.window.showWarningMessage(
            `Delete changelist "${changelist.name}"? Files will be moved to default changelist.`,
            'Delete',
            'Cancel'
        );

        if (choice === 'Delete') {
            await this.changelistManager.deleteChangelist(changelist.id);
            vscode.window.showInformationMessage(`Deleted changelist: ${changelist.name}`);
        }
    }

    private async renameChangelist(item?: ChangelistTreeItem): Promise<void> {
        let changelist = item?.changelist;

        if (!changelist) {
            // Show changelist picker
            const changelists = this.changelistManager.getChangelists();
            const items = changelists.map(cl => ({
                label: cl.name,
                description: `${cl.files.length} files`,
                changelist: cl
            }));

            const selected = await vscode.window.showQuickPick(items, {
                placeHolder: 'Select changelist to rename'
            });

            if (!selected) {
                return;
            }

            changelist = selected.changelist;
        }

        if (!changelist) {
            return;
        }

        const newName = await vscode.window.showInputBox({
            prompt: 'Enter new changelist name',
            value: changelist.name,
            validateInput: (value) => {
                if (!value || value.trim().length === 0) {
                    return 'Changelist name cannot be empty';
                }
                return undefined;
            }
        });

        if (newName && newName.trim() !== changelist.name) {
            await this.changelistManager.renameChangelist(changelist.id, newName.trim());
            vscode.window.showInformationMessage(`Renamed changelist to: ${newName}`);
        }
    }

    private async moveToChangelist(item?: FileTreeItem): Promise<void> {
        if (!item) {
            vscode.window.showErrorMessage('No file selected');
            return;
        }

        // Get list of changelists (excluding current one)
        const changelists = this.changelistManager.getChangelists()
            .filter(cl => cl.id !== item.changelist.id);

        const items = changelists.map(cl => ({
            label: cl.name,
            description: `${cl.files.length} files`,
            changelist: cl
        }));

        // Add option to create new changelist
        items.push({
            label: '$(plus) Create new changelist...',
            description: '',
            changelist: null as any
        });

        const selected = await vscode.window.showQuickPick(items, {
            placeHolder: 'Select target changelist'
        });

        if (!selected) {
            return;
        }

        if (!selected.changelist) {
            // Create new changelist
            await this.createChangelist();
            return;
        }

        // Move file to selected changelist
        const relativePath = this.changelistManager.getRelativePath(item.resourceUri!);
        await this.changelistManager.addFileToChangelist(selected.changelist.id, relativePath);

        vscode.window.showInformationMessage(
            `Moved ${relativePath} to ${selected.changelist.name}`
        );
    }
}